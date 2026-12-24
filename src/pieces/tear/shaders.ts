import { glslKit } from '../../core';
import { tearSmearGlsl } from './smear';

/** The table and the sheet's outline: shared by the paper and by its shadow. */
const tearCutGlsl = `
uniform sampler2D path;
uniform vec4 cut;    // where the tear enters, which way it runs
uniform vec4 span;   // table length, tip, side (-1 0 1), 1 = nothing is torn yet beyond the tip
uniform vec4 sheet;  // half width, half height, pixel size
// x: distance to the fracture, y: bevel, z: way along the tear
vec3 tearAt(vec2 p) {
  vec2 r = p - cut.xy;
  float s = dot(r, cut.zw), c = r.x * cut.w - r.y * cut.z;
  vec4 k = texture(path, vec2(clamp(s / span.x, 0.0, 1.0) * (1023.0 / 1024.0) + 0.5 / 1024.0, 0.5));
  return vec3((c - k.x - k.y) * k.w, k.z * smoothstep(0.0, 0.05, span.y - s), s);
}`;

const tearLightGlsl = `
uniform sampler2D shade0, shade1, shade2;
uniform vec2 area;     // half size of the shadow maps
uniform vec4 lamp;     // direction, strength of the shadows
float litAt(vec2 q, float z) {
  vec2 at = q / area * 0.5 + 0.5;
  vec2 far = texture(shade2, at).xy;
  vec2 mid = texture(shade1, at).xy;
  float h = max(far.y / max(far.x, 0.004), mid.y / max(mid.x, 0.004));
  // The higher the paper, the wider its penumbra.
  float k = smoothstep(0.02, 0.3, h);
  float near = mix(texture(shade0, at).x, mid.x, smoothstep(0.0, 0.5, k));
  float cover = mix(near, far.x, smoothstep(0.35, 1.0, k) * 0.8);
  float under = smoothstep(0.0, 0.05, h - z) ;
  return clamp(cover * mix(1.0, 0.62, k) * (z > 0.001 ? under : 1.0), 0.0, 1.0);
}`;

export const tearBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 c = texture(src, uv) * 0.1964;
  c += (texture(src, uv + dir * 1.411) + texture(src, uv - dir * 1.411)) * 0.2969;
  c += (texture(src, uv + dir * 3.294) + texture(src, uv - dir * 3.294)) * 0.0945;
  c += (texture(src, uv + dir * 5.176) + texture(src, uv - dir * 5.176)) * 0.0104;
  o = c;
}`;

export const tearCastVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 rest; layout(location = 1) in vec4 pos;
uniform vec2 area; uniform vec3 fall;
out vec2 p; out float z;
void main() {
  p = rest; z = pos.z;
  gl_Position = vec4((pos.xy - fall.xy * pos.z) / area, 0.0, 1.0);
}`;
export const tearCastFrag = `#version 300 es
precision highp float;
in vec2 p; in float z; out vec4 o;
${tearCutGlsl}
void main() {
  if (abs(p.x) > sheet.x || abs(p.y) > sheet.y) discard;
  if (span.z != 0.0) {
    vec3 t = tearAt(p);
    if (t.z > span.y || t.x * span.z < 0.0) discard;
  }
  float c = smoothstep(0.003, 0.05, z);
  o = vec4(c, c * z, 0.0, c);
}`;

export const tearPaperVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 rest; layout(location = 1) in vec4 pos;
uniform mat4 view;
out vec2 p; out vec4 w;
void main() { p = rest; w = pos; gl_Position = view * vec4(pos.xyz, 1.0); }`;

/** The same paper twice, now and a moment later: how far every point of it travels. */
export const tearMoveVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 rest; layout(location = 1) in vec4 pos; layout(location = 2) in vec4 next;
uniform mat4 view, view2;
out vec2 p; out vec4 a, b;
void main() { p = rest; a = view * vec4(pos.xyz, 1.0); b = view2 * vec4(next.xyz, 1.0); gl_Position = a; }`;
export const tearMoveFrag = `#version 300 es
precision highp float;
in vec2 p; in vec4 a, b; out vec4 o;
uniform float loose; // 0 = the table
${tearCutGlsl}${tearSmearGlsl}
void main() {
  if (loose > 0.5) {
    if (abs(p.x) > sheet.x || abs(p.y) > sheet.y) discard;
    if (span.z != 0.0) {
      vec3 t = tearAt(p);
      if (t.z <= span.y && t.x * span.z < -abs(t.y)) discard;
    }
  }
  o = smearOf(a, b);
}`;

/** The picture on the table. */
export const tearTableFrag = `#version 300 es
precision highp float;
in vec2 p; in vec4 w; out vec4 o;
uniform sampler2D picture; uniform vec4 sheet;
uniform vec4 cut, veil0, veil1; // where flat paper still covers the table: before a line, on one side of the tear
uniform vec2 sides;
${glslKit}${tearLightGlsl}
void main() {
  vec2 r = p - cut.xy;
  float aside = r.x * cut.w - r.y * cut.z;
  if ((dot(p, veil0.xy) < veil0.z && aside < sides.x) || (dot(p, veil1.xy) < veil1.z && aside > sides.y)) discard;
  vec3 c = toLinear(texture(picture, p / sheet.xy * 0.5 + 0.5).rgb);
  o = vec4(c * (1.0 - lamp.w * litAt(p, 0.0)), 1.0);
}`;

export const tearPaperFrag = `#version 300 es
precision highp float;
in vec2 p; in vec4 w; out vec4 o;
uniform sampler2D picture, grit;
uniform vec4 bend;   // the way across the rulings, the line where bending starts, gloss
uniform vec2 feel;   // roughness, tension
uniform vec2 nib;    // where the tear hangs
uniform vec4 creases[8]; // each: direction, start, length; width, depth, bow, how far aside
uniform vec3 core, back, eye, fall;
${glslKit}${tearCutGlsl}${tearLightGlsl}
void main() {
  // Slopes are taken once, out here: inside a branch a card may not know them.
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec2 e = sheet.xy - abs(p), fe = max(abs(dx) + abs(dy), vec2(1e-5));
  // Lying flat, the sheet ends where the stage does, and nothing may peep in at the border.
  float cover = w.z < 0.0004 ? 1.0 : clamp(min(e.x / fe.x, e.y / fe.y) + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;
  vec3 N = vec3(-bend.xy * sin(w.w), cos(w.w));
  vec3 V = normalize(eye - w.xyz);
  float facing = dot(N, V);
  bool front = facing > 0.0;
  // The outline of a fold is no edge of the sheet; it needs its own soft pixel.
  // A strip of the back thinner than that would only show as a dotted line.
  cover *= clamp(abs(facing) / max(fwidth(facing), 1e-4) + (front ? 0.3 : -0.6), 0.0, 1.0);
  float u = dot(p, bend.xy) - bend.z;
  float naked = 0.0, height = 0.0, along = 0.0;
  vec4 g = vec4(0.5);
  vec3 t = vec3(9.0);
  if (span.z != 0.0) {
    t = tearAt(p);
    float px = clamp(fwidth(t.x), 1e-5, 0.006);
    // Ahead of the tip the sheet is still one: the left half reaches a little under the right one, so no seam shows.
    bool whole = t.z > span.y;
    if (whole) {
      if (span.z > 0.0 || u > 0.0) { if (t.x * span.z < 0.0) discard; }
      else if (t.x > 0.03) discard;
    } else {
      if (t.x * span.z < -abs(t.y) - 0.02) discard;
      // Fibres matter next to the fracture only; the rest of the sheet is spared the work.
      if (abs(t.x) < abs(t.y) + 0.03) {
        g = textureGrad(grit, p * 2.7, dx * 2.7, dy * 2.7);
        float fine = textureGrad(grit, p * 7.3 + 0.37, dx * 7.3, dy * 7.3).x;
        // Fibres: the split follows bundles, single hairs stand out of it.
        float hair = (g.x - 0.42) * 0.01 + (fine - 0.42) * 0.0035;
        float open = smoothstep(0.0, 0.03, span.y - t.z);
        float d = t.x + hair * feel.x * open;
        float printEdge = t.y + ((g.z - 0.5) * 0.012 + (fine - 0.42) * 0.0035) * feel.x * open * step(0.0005, abs(t.y));
        float left = max(0.0, printEdge) - d, right = d - min(0.0, printEdge);
        float mine = span.z < 0.0 ? left : right;
        cover *= clamp(mine / px + 0.5, 0.0, 1.0);
        if (cover <= 0.0) discard;
        float seen = span.z < 0.0 ? (front ? d - printEdge : d) : (front ? printEdge - d : -d);
        naked = clamp(seen / px + 0.5, 0.0, 1.0) * step(0.0005, abs(t.y));
        // Bare core thins out into single hairs.
        cover *= mix(1.0, clamp(mine / clamp(abs(t.y) * 0.3, 0.0008, 0.005) + (g.x + fine - 0.7) * 1.5 + 0.4, 0.0, 1.0), naked);
        height = clamp(mine / max(abs(t.y), 0.002), 0.0, 1.0);
        along = clamp(seen / 0.006, 0.0, 1.0);
        g.w = fine;
        g.y = g.x - textureGrad(grit, p * 2.7 + lamp.xy * 0.011, dx * 2.7, dy * 2.7).x;
      }
    }
  }
  vec3 col = back * (0.72 + 0.105 * textureGrad(grit, p * 2.3, dx * 2.3, dy * 2.3).x + 0.3 * textureGrad(grit, p * 3.1, dx * 3.1, dy * 3.1).y);
  if (front) col = toLinear(textureGrad(picture, p / sheet.xy * 0.5 + 0.5, dx / sheet.xy * 0.5, dy / sheet.xy * 0.5).rgb);
  if (feel.y > 0.0 && span.z != 0.0) {
    // The sheet is under load where the tear hangs: a shallow dent ahead of it and a few creases of their own length.
    vec2 r = p - nib;
    float far = length(r);
    if (far < 0.42) {
      vec2 tilt = vec2(0.0);
      for (int i = 0; i < 4; i++) {
        vec4 way = creases[i * 2], form = creases[i * 2 + 1];
        float l = dot(r, way.xy) - way.z, k = l / way.w;
        // Never quite straight, and folded harder on one side than on the other.
        float c = (r.x * way.y - r.y * way.x + form.w + form.z * l * l) / (form.x * (0.55 + 0.9 * clamp(k, 0.0, 1.0)));
        c *= c > 0.0 ? 0.45 : 1.6;
        tilt += vec2(way.y, -way.x) * form.y * c * exp(1.0 - c * c * 1.6) * smoothstep(0.0, 0.22, k) * (1.0 - smoothstep(0.35, 1.0, k));
      }
      tilt += r / 0.09 * exp(-far * far / 0.009) * 0.016;
      N = normalize(N + vec3(tilt * feel.y * smoothstep(0.002, 0.02, far), 0.0));
    }
  }
  if (!front) N = -N;
  float shadow = litAt(w.xy - fall.xy * w.z, w.z);
  float sun = max(dot(N, lamp.xyz), 0.0) / lamp.z;
  float light = 0.44 * (0.7 + 0.3 * N.z) + 0.56 * sun;
  light *= 1.0 - lamp.w * shadow;
  // A long soft box: the sheen of a coated sheet, nothing at all where it lies flat.
  vec3 R = reflect(-V, N), F = reflect(-V, vec3(0.0, 0.0, 1.0));
  float box = smoothstep(0.8, 1.0, dot(R, lamp.xyz)), flatBox = smoothstep(0.8, 1.0, dot(F, lamp.xyz));
  // A tight lamp in a wide dim studio, so that black paper still shows its shape.
  box = box * box - flatBox * flatBox + 0.3 * (smoothstep(-0.3, 1.0, dot(R, lamp.xyz)) - smoothstep(-0.3, 1.0, dot(F, lamp.xyz)));
  float rim = pow(1.0 - clamp(abs(facing), 0.0, 1.0), 4.0);
  vec3 shine = vec3(max(box, 0.0) * 0.2 + rim * 0.1) * (front ? bend.w : bend.w * 0.25) * (1.0 - naked);
  if (naked > 0.0) {
    // The core came apart in two layers; hairs catch the light on one side and shade the other.
    float layer = height - 0.45 - (g.z - 0.5) * 1.3 + (g.w - 0.4) * 0.25;
    vec3 raw = core * (0.72 + 0.4 * g.x + 0.3 * g.w + 0.75 * g.y);
    raw *= mix(1.12, 0.86, smoothstep(-0.04, 0.05, layer)) * (1.0 - 0.3 * exp(-layer * layer * 160.0));
    raw += (vec3(0.5) + core) * 0.16 * smoothstep(0.35, 0.0, height) * (0.4 + g.x);
    raw *= mix(0.6, 1.0, along);        // the print's edge stands a little above the core
    col = mix(col, raw, naked);
  }
  o = vec4((col * light + shine) * cover, cover);
}`;
