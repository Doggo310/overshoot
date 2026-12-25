import { glslKit } from '../../core';

const contactHead = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
`;

/** Silver grain: `n` is noise with a mean of one half, strongest in the middle tones. */
const contactGrain = `
float silver(float l, float n) { return max(0.0, l + (n - 0.5) * 0.62 * sqrt(max(l, 0.0)) * (1.12 - l) * 0.42); }
float light(float c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, 2.4), step(0.04045, c)); }
`;

/** One plate of the roll, in shades of grey: film knows nothing else. */
export const contactPlateFrag = `${contactHead}in vec2 uv; uniform sampler2D src; out vec4 o;
void main() { vec3 c = texture(src, vec2(uv.x, uv.y)).rgb; o = vec4(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 0.0, 1.0); }`;

/**
 * The sheet: six strips of film and what the paper saw through them. Everything is computed from millimetres, so
 * the perforations stay exact from the whole sheet down to a single one.
 */
export const contactSheetFrag = `${contactHead}out vec4 o;
uniform mat3 lens; uniform vec4 view; // px of the middle, px per css px, focal length
uniform vec4 strip[6]; uniform vec4 shot[30]; uniform vec4 shut[30];
uniform sampler2DArray roll; uniform sampler2D edge; uniform sampler2D noise;
uniform vec4 plateSize; // plate width, atlas columns, atlas rows, millimetres per atlas row
uniform vec4 mood; // 1 = film on a light box, gloss, light on the sheet, fog
uniform vec4 lean; // direction the paper is seen from
uniform vec4 peel; // the clear film with the marks: x, y, angle, present
uniform vec4 clear; // middle of it, half its size, how far its edge smears
${glslKit}${contactGrain}
float box(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 px = (gl_FragCoord.xy - view.xy) / view.z; px.y = -px.y;
  vec3 q = lens * vec3(px, 1.0);
  vec2 at = q.xy / q.z;
  float fp = max(length(dFdx(at)), length(dFdy(at))); // millimetres per pixel
  float neg = mood.x;
  float ground = mix(0.0030, 0.90, neg), base = mix(0.0155, 0.56, neg);
  float row = clamp(floor(at.y / 36.6), 0.0, 5.0);
  vec4 s = strip[int(row)];
  vec2 d = at - s.xy;
  vec2 l = vec2(dot(d, s.zw), dot(d, vec2(-s.w, s.z)));
  float ends = row == 5.0 ? 1.0 : 0.0;
  float film = box(l - vec2(95.0, 17.5), vec2(95.0, 17.5), 0.15);
  float on = clamp(0.5 - film / fp, 0.0, 1.0);
  float col = clamp(floor(l.x / 38.0), 0.0, 4.0);
  int i = int(row * 5.0 + col + 0.5);
  vec4 a = shot[i], b = shut[i];
  vec2 c = vec2(l.x - col * 38.0 - 19.0, l.y - 17.5); // from the middle of the frame

  // Perforations: 2.8 by 1.98, every 4.75, 2.01 from the edge.
  vec2 hole = vec2(mod(l.x, 4.75) - 2.375, abs(c.y) - 14.5);
  float hd = box(hole, vec2(1.4, 0.99), 0.5);
  float through = clamp(0.5 - hd / fp, 0.0, 1.0);

  // Edge print: each frame has a cell for the upper and one for the lower rim.
  float rim = c.y < 0.0 ? 0.0 : 1.0;
  float k = (row * 5.0 + col) * 2.0 + rim;
  vec2 cell = vec2((c.x + 19.0) / 38.0, (abs(c.y) - 15.5) / plateSize.w);
  cell.y = rim < 0.5 ? 1.0 - cell.y : cell.y;
  float inCell = step(0.0, cell.y) * step(cell.y, 1.0);
  vec2 slot = vec2(mod(k, plateSize.y), floor(k / plateSize.y));
  float dens = float(textureSize(edge, 0).x) / (plateSize.y * 38.0);
  float text = textureLod(edge, (slot + clamp(cell, 0.004, 0.996)) / plateSize.yz, max(0.0, log2(fp * dens) - 0.35)).r * inCell;

  float tone = mix(base, ground, through);
  tone = mix(tone, mix(0.50, 0.035, neg), text);

  // The picture itself, with the soft corners of the camera's gate.
  float gate = box(c, vec2(18.0, 12.0), 0.35) + (texture(noise, l * 0.006).r - 0.5) * 0.13;
  float seen = clamp(0.5 - gate / fp, 0.0, 1.0);
  vec2 g = c / vec2(36.0, 24.0);
  vec2 uvp = b.x > 0.5 ? vec2(-c.y / 36.0 / 1.5, c.x / 36.0) : g;
  uvp = a.xy + uvp * a.z;
  float lod = log2(max(1e-4, fp * plateSize.x * a.z / (b.x > 0.5 ? 54.0 : 36.0))) - 0.35;
  float lum = light(textureLod(roll, vec3(uvp, a.w), max(0.0, lod)).r) * exp2(b.y);
  lum = lum / (1.0 + max(0.0, lum - 0.55) * 0.35);
  float n = texture(noise, (l + a.xy * 60.0) * 0.105).r;
  lum = silver(lum, n);
  lum = mix(0.004 + lum * 0.93, 0.03 + 0.60 * pow(1.0 - clamp(sqrt(lum), 0.0, 1.0), 1.7), neg);
  lum = mix(lum, mix(0.0045, 0.70, neg), b.z); // lifted out: its place is empty
  tone = mix(tone, lum, seen);

  // The end of the roll saw daylight.
  float day = mood.w * ends * smoothstep(-0.12, 0.30, (l.x - 177.0 + 2.6 * sin(l.y * 0.19 + 0.6) + 0.9 * sin(l.y * 0.66)) / 13.0);
  tone = mix(tone, mix(0.86, 0.02, neg), day * (1.0 - through * (1.0 - neg)));
  tone = mix(ground, tone, on);
  // A print is lit from the left; the surface is glossy and not quite flat.
  tone *= mix(1.0 + 0.16 * clamp(-(at.x - 95.0) / 130.0, -1.0, 1.0), 1.0, neg);
  vec2 wave = vec2(sin(at.x * 0.047 + at.y * 0.021 + 1.3) + 0.6 * sin(at.y * 0.083 - at.x * 0.031), cos(at.y * 0.052 - at.x * 0.017) + 0.6 * sin(at.x * 0.071 + 2.1));
  vec2 ray = px / view.w * lean.z + lean.xy + wave * 0.022 + (texture(noise, at * 0.05).rg - 0.5) * 0.02;
  float band = dot(ray, vec2(0.86, -0.51)) + 0.47;
  float shine = (smoothstep(-0.17, -0.02, band) - smoothstep(0.02, 0.22, band)) * (0.75 + 0.25 * smoothstep(0.0, 0.03, abs(band - 0.03)));
  tone += shine * mood.y * (1.0 - neg);

  // Clear film with the marks on it: only there to be seen when it leaves.
  if (peel.w > 0.0) {
    vec2 e = at - clear.xy - peel.xy;
    e = vec2(cos(peel.z) * e.x + sin(peel.z) * e.y, cos(peel.z) * e.y - sin(peel.z) * e.x);
    float pd = box(e, vec2(clear.z, clear.z * 1.4 + 400.0), 1.0);
    float sheet = clamp(0.5 - pd / fp, 0.0, 1.0);
    float gleam = exp(-pow((e.x * 0.8 + e.y * 0.6 + peel.x * 0.9) / (clear.z * 0.35), 2.0));
    tone = mix(tone, tone * 0.95 + 0.004 + 0.055 * gleam, sheet * peel.w);
    float smear = max(fp * 1.2, clear.w);
    tone += (1.0 - smoothstep(0.0, smear, abs(pd))) * 0.5 * min(1.0, 3.0 * fp / smear);
  }
  o = vec4(vec3(toSrgb(vec3(clamp(tone * mood.z, 0.0, 1.0))).r), 1.0);
}`;

/** Grease pencil: a ribbon that leaves wax on the high points of the surface. */
export const contactWaxVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 at; layout(location = 1) in vec2 edge; layout(location = 2) in vec3 info;
uniform mat3 place; // from the stroke's own measure to px from the middle of the stage
uniform vec4 view; uniform vec2 size; uniform float fat; // seen from far off the line is drawn wider, or it would be a hair
out vec3 v; out vec2 w;
void main() {
  vec3 p = place * vec3(at + edge * fat, 1.0);
  vec2 px = p.xy / p.z * view.z; px.y = -px.y;
  v = info; w = at + edge * fat;
  gl_Position = vec4((px + view.xy) / size * 2.0 - 1.0, 0.0, 1.0);
}`;
export const contactWaxFrag = `${contactHead}in vec3 v; in vec2 w; out vec4 o;
uniform vec4 ink; // colour in linear light, tooth per unit
uniform vec4 reach; // how far the tip has come, width, seed, share of the exposure
uniform sampler2D noise;
${glslKit}
void main() {
  float side = abs(v.y);
  float fw = fwidth(v.y);
  float n = texture(noise, w * ink.w + reach.z).r;
  float m = texture(noise, w * ink.w * 0.31 + reach.z * 1.7).g;
  float tip = smoothstep(0.0, reach.y * 0.5, reach.x - v.x - side * side * reach.y * 0.4) * smoothstep(-0.02, reach.y * 0.4, v.x - side * side * reach.y * 0.3);
  // Profile of a blunt tip against the tooth of the surface.
  float push = v.z * (1.0 - 0.75 * side * side * side) + (m - 0.5) * 0.35;
  float wax = smoothstep(0.12, 0.42, push - (1.0 - n) * 0.62);
  float a = wax * tip * clamp((1.0 - side) / max(fw, 1e-4) + 0.2, 0.0, 1.0);
  vec3 c = ink.rgb * (0.80 + 0.34 * n * v.z + 0.10 * (m - 0.5));
  a *= reach.w;
  o = vec4(toSrgb(c) * a, a);
}`;

/** Words lying on the sheet. */
export const contactTypeVert = `#version 300 es
precision highp float;
uniform mat3 place; uniform vec4 view; uniform vec2 size; uniform vec4 rect;
out vec2 t;
void main() {
  vec2 c = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vec3 p = place * vec3(rect.xy + rect.zw * c, 1.0);
  vec2 q = (p.xy / p.z * view.z * vec2(1.0, -1.0) + view.xy) / size * 2.0 - 1.0;
  t = c;
  gl_Position = vec4(q * p.z, 0.0, p.z); // foreshortened like the sheet it lies on
}`;
export const contactTypeFrag = `${contactHead}in vec2 t; uniform sampler2D words; uniform vec3 ink; out vec4 o;
void main() { float a = texture(words, t).r; o = vec4(ink * a, a); }`;

/**
 * The exposure: every pixel looks along its own way through the open shutter, at the sheet, at the page below and at
 * the frame that has come loose. Sums are done in linear light.
 */
export const contactFilmFrag = `${contactHead}out vec4 o;
uniform vec4 view; uniform vec2 size; // as above; px of the canvas
uniform sampler2D scene; uniform vec4 field; // scene: 1/size, offset of the stage in it
uniform sampler2DArray roll; uniform sampler2D noise; uniform sampler2D words;
uniform mat3 way0; uniform mat3 way1; uniform mat3 into0; uniform mat3 into1;
uniform vec4 pane0; uniform vec4 pane1; // window on the plate
uniform vec4 side0; uniform vec4 side1; // width and height of the loose frame in px
uniform vec4 loose; // layer, level, there at all, negative
uniform vec4 shade; // strength, softness in px, offset
uniform vec4 page; // the page lies below, samples, jitter, exposure
uniform vec4 pit; // middle and half size of the loose frame, in px from the middle
uniform vec3 paper; uniform vec3 ink;
${glslKit}${contactGrain}
void main() {
  vec2 px = (gl_FragCoord.xy - view.xy) / view.z; px.y = -px.y;
  float word = page.x > 0.5 ? texelFetch(words, ivec2(int(gl_FragCoord.x), int(size.y - gl_FragCoord.y)), 0).r : 0.0;
  vec3 below = mix(toLinear(paper), toLinear(ink), word);
  vec2 sd = abs(px - pit.xy - shade.zw) - pit.zw;
  float dark = 1.0 - shade.x * (1.0 - smoothstep(-shade.y, shade.y, max(sd.x, sd.y)));
  float jit = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) * page.z;
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 40; k++) {
    if (float(k) >= page.y) break;
    float s = page.y < 1.5 ? 0.5 : (float(k) + 0.5 + jit) / page.y;
    float cover = 0.0;
    vec3 c = below;
    float l = 0.0;
    if (loose.z > 0.5) {
      vec3 h = into0 * vec3(px, 1.0) * (1.0 - s) + into1 * vec3(px, 1.0) * s;
      vec2 u = h.xy / h.z;
      vec4 r = mix(side0, side1, s);
      vec2 e = (0.5 - abs(u - 0.5)) * r.xy * view.z;
      cover = clamp(e.x + 0.5, 0.0, 1.0) * clamp(e.y + 0.5, 0.0, 1.0);
      if (cover > 0.0) {
        vec4 w = mix(pane0, pane1, s);
        vec2 g = clamp(u, 0.0, 1.0);
        vec2 at = w.xy + g * w.zw;
        l = light(textureLod(roll, vec3(at, loose.x), loose.y).r);
        l = l / (1.0 + max(0.0, l - 0.55) * 0.35);
        l = 0.004 + 0.93 * silver(l, texture(noise, at * vec2(36.0, 24.0) * 0.105 / max(0.3, r.z)).r);
        l = mix(l, 0.03 + 0.60 * pow(1.0 - clamp(sqrt(l), 0.0, 1.0), 1.7), loose.w);
      }
    }
    if (cover < 1.0 && page.x < 0.5) {
      vec3 h = way0 * vec3(px, 1.0) * (1.0 - s) + way1 * vec3(px, 1.0) * s;
      vec2 at = h.xy / h.z * view.z; at.y = -at.y;
      c = toLinear(texture(scene, (at + view.xy + field.zw) * field.xy).rgb) * dark * page.w;
    }
    sum += mix(c, vec3(l), cover);
  }
  o = vec4(toSrgb(sum / page.y) + dither(gl_FragCoord.xy), 1.0);
}`;
