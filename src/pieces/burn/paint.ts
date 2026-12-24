import { glslKit } from '../../core';

/** Smooth noise that repeats: r and g are soft clouds, b is finer, a is grain. */
export const burnNoiseFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
float h(vec2 p, float s) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + s * 0.137); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, float k, float s) {
  p *= k; vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h(mod(i, k), s), h(mod(i + vec2(1.0, 0.0), k), s), f.x), mix(h(mod(i + vec2(0.0, 1.0), k), s), h(mod(i + vec2(1.0, 1.0), k), s), f.x), f.y);
}
float cloud(float k, float s) { return n(uv, k, s) * 0.5 + n(uv, k * 2.0, s + 1.0) * 0.27 + n(uv, k * 4.0, s + 2.0) * 0.15 + n(uv, k * 8.0, s + 3.0) * 0.08; }
void main() { o = vec4(cloud(4.0, 1.0), cloud(5.0, 11.0), cloud(24.0, 21.0), n(uv, 256.0, 31.0)); }`;

/**
 * Blisters. Every pixel learns which one it belongs to: the way to its middle (in stage heights), how far the
 * wall is (0 at the wall, about 1 in the middle) and a number of its own.
 */
export const burnCellFrag = `#version 300 es
precision highp float; in vec2 uv; uniform float size, seed, aspect; out vec4 o;
vec3 h(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + seed * 0.0917); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y) / size;
  p += 0.2 * vec2(sin(p.y * 1.7 + seed), sin(p.x * 1.3 + seed * 2.0)) + 0.045 * vec2(sin(p.y * 7.1 + p.x * 3.0), sin(p.x * 6.3 - p.y * 4.0));
  vec2 i = floor(p), f = p - i, near = vec2(0.0), cell = vec2(0.0);
  float best = 1e3, id = 0.0, wall = 1e3, w0 = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec3 r = h(i + g);
    vec2 d = g + 0.08 + 0.84 * r.xy - f; float w = r.z * r.z * 0.34, k = dot(d, d) - w;
    if (k < best) { best = k; near = d; cell = g; id = r.z; w0 = w; }
  }
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = cell + vec2(float(x), float(y)); if (x == 0 && y == 0) continue;
    vec3 r = h(i + g); vec2 d = g + 0.08 + 0.84 * r.xy - f; vec2 a = d - near; float l = length(a);
    float k = dot(d, d) - r.z * r.z * 0.34;
    float e = (k - best) / (2.0 * max(l, 0.05)), m = max(0.24 - abs(wall - e), 0.0) / 0.24; // round corners: soap, not crystal
    wall = min(wall, e) - m * m * 0.06;
  }
  o = vec4(near * size, clamp(wall * 2.0, 0.0, 1.0), id);
}`;

/** The coarse grid of arrival times made smooth, together with its slope: r = time, gb = slope per stage height. */
export const burnLevelFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 cells; uniform float unit; out vec4 o;
void main() {
  vec2 p = uv * cells - 0.5, i = floor(p), f = p - i;
  vec4 wx = vec4(pow(1.0 - f.x, 3.0), 3.0 * f.x * f.x * f.x - 6.0 * f.x * f.x + 4.0, 0.0, f.x * f.x * f.x) / 6.0; wx.z = 1.0 - wx.x - wx.y - wx.w;
  vec4 wy = vec4(pow(1.0 - f.y, 3.0), 3.0 * f.y * f.y * f.y - 6.0 * f.y * f.y + 4.0, 0.0, f.y * f.y * f.y) / 6.0; wy.z = 1.0 - wy.x - wy.y - wy.w;
  vec4 sx = vec4(-0.5 * (1.0 - f.x) * (1.0 - f.x), 1.5 * f.x * f.x - 2.0 * f.x, 0.0, 0.5 * f.x * f.x); sx.z = -sx.x - sx.y - sx.w;
  vec4 sy = vec4(-0.5 * (1.0 - f.y) * (1.0 - f.y), 1.5 * f.y * f.y - 2.0 * f.y, 0.0, 0.5 * f.y * f.y); sy.z = -sy.x - sy.y - sy.w;
  vec3 s = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 q = clamp(i + vec2(float(x), float(y)) - 1.0, vec2(0.0), cells - 1.0);
    float v = texelFetch(src, ivec2(q), 0).r;
    s += v * vec3(wx[x] * wy[y], sx[x] * wy[y], wx[x] * sy[y]);
  }
  o = vec4(s.x, s.yz / unit, 1.0);
}`;

/** Where a point of the screen lies on the strip, and what the strip holds beside the pictures. */
const burnStripKit = `
uniform sampler2D sheet, noise;
uniform vec4 view;    // strip position in frames, zoom, sideways, tilt
uniform float aspect, edge, scratch, clock;
uniform vec2 px;
uniform vec3 lamp;
const float PITCH = 1.055;
vec2 onStrip(vec2 uv) { // x: 0..1 across the picture, y: stage heights along the strip
  vec2 q = vec2((uv.x - 0.5) * aspect, 0.5 - uv.y);
  float c = cos(view.w), s = sin(view.w);
  q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) / view.y;
  return vec2(q.x / aspect + 0.5 + view.z, q.y + 0.5 + view.x * PITCH);
}
/* The bare lamp on the screen: more than white in the middle, its own colour towards the corners. */
vec3 bulb(vec2 uv) {
  vec2 m = (uv - 0.5) * vec2(min(aspect, 1.5), 1.0);
  return mix(vec3(1.9), lamp * 1.02, smoothstep(0.2, 1.25, length(m)));
}
/* The black border with its holes. a = 1 where there is border. */
vec4 border(vec2 p, float soft, vec2 uv) {
  float l = -p.x, r = p.x - 1.0;
  float side = max(l, r);
  if (side < 0.0) return vec4(0.0);
  float x = r > 0.0 ? 0.5 + 0.5 * r / edge : 0.5 * (1.0 - l / edge);
  float y = p.y / PITCH;
  // Past the edge of the strip nothing stops the light.
  float past = smoothstep(1.0, 1.0 + max(0.012, 2.4 / (px.x * edge)) / view.y + soft * 0.3, side / edge);
  past *= past; // the lamp is brighter than white: in equal parts it would eat the soft edge
  vec3 t = textureLod(sheet, vec2(x, y), max(soft * 5.0, -log2(view.y))).rgb;
  return vec4(mix((t * t * 3.0 + 0.004) * lamp, bulb(uv), past), 1.0);
}
/* Long scratches: light where the emulsion is gone, dark where dirt is caught. */
float lines(vec2 p) {
  float n = textureLod(noise, vec2(p.x * 0.83 + 0.11, p.y * 0.012), 0.0).a;
  float m = textureLod(noise, vec2(p.x * 1.31 + 0.47, p.y * 0.02 + 0.3), 0.0).a;
  return smoothstep(0.93, 1.0, n) - 0.6 * smoothstep(0.95, 1.0, m);
}
`;

/** One picture, jammed in front of the lamp. */
export const burnFilmFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D pic, level, big, small;
uniform float reach, focus, flick, on, fine, held;
uniform vec3 amber;
uniform int taps;
${glslKit}${burnStripKit}
vec3 soft(vec2 p, float r) {
  if (r < 0.0004) return toLinear(textureLod(pic, p, 0.0).rgb);
  float n = float(taps), lod = max(0.0, log2(r * px.y * 3.4 / sqrt(n)));
  vec3 s = toLinear(textureLod(pic, p, lod).rgb);
  for (int i = 0; i < 24; i++) {
    if (i >= taps) break;
    float a = float(i) * 2.39996 + 0.4, k = sqrt((float(i) + 0.7) / n) * r;
    s += toLinear(textureLod(pic, p + vec2(cos(a) / aspect, sin(a)) * k, lod).rgb);
  }
  return s / (n + 1.0);
}
void main() {
  vec2 p = onStrip(uv);
  vec4 rim = border(p, focus * 0.1, uv);
  float at = p.y / PITCH + (PITCH - 1.0) * 0.5 / PITCH;
  float frame = floor(at);
  vec2 q = vec2(p.x, p.y - frame * PITCH); // inside this frame
  /* The lamp heats what stands in the gate: a little of the next frame too, if the strip slipped. */
  vec2 b = vec2(p.x, p.y - held * PITCH);
  vec4 lv = textureLod(level, b, 0.0);
  float s = reach - lv.r;
  vec2 out1 = lv.gb / max(length(lv.gb), 0.3);          // away from the fire
  float warm = smoothstep(-0.5, -0.02, s);
  vec4 fog = textureLod(noise, b * vec2(aspect, 1.0) * 0.6 + vec2(0.0, clock * 0.05), 0.0);

  /* The heated film sags: it buckles in slow waves and is pulled away from every opening. */
  vec2 sag = (fog.rg - 0.5) * 0.09 * warm * warm + out1 * -0.05 * warm * warm;
  vec2 g = b + sag * vec2(1.0 / aspect, 1.0);

  /* Blisters: round while they are alone, walls against each other once they are crowded. */
  float inA = 0.0, inB = 0.0, onA = 0.0, onB = 0.0, thin = 0.0, e = -1.0;
  vec2 n = vec2(0.0);
  if (s > -0.6) {
    vec4 A = textureLod(big, g, 0.0), B = textureLod(small, g, 0.0);
    float sA = reach - textureLod(level, g + vec2(A.x / aspect, A.y) * 0.8, 0.0).r + (A.a - 0.5) * 0.1;
    float sB = reach - textureLod(level, g + vec2(B.x / aspect, B.y), 0.0).r + (B.a - 0.5) * 0.08;
    float upA = smoothstep(-0.3, -0.06, sA), upB = smoothstep(-0.17, -0.03, sB);
    vec2 toA = A.xy / fine, toB = B.xy / (fine * 0.3);
    inA = min(A.b * 1.2, (upA * 0.95 - length(toA)) * 2.2); inB = min(B.b * 1.2, (upB - length(toB)) * 2.2);
    float domeA = clamp(inA, 0.0, 1.0), domeB = clamp(inB, 0.0, 1.0);
    onA = smoothstep(0.0, 0.05, inA) * upA; onB = smoothstep(0.0, 0.12, inB) * upB;
    n = toA * (domeA - 1.0) * onA * 1.5 + toB * (domeB - 1.0) * onB * 0.7;
    thin = onA * domeA * 0.55 + onB * domeB * 0.3;
    // Openings start in the middle of a blister, where it is thinnest; the walls go last.
    e = mix(s, sA, smoothstep(0.0, 0.4, A.b)) + 0.11 * (A.b - 0.62) + 0.045 * (B.b - 0.6) + (fog.b - 0.5) * 0.05;
  }
  // The edge is as wide as a pixel is here, never less: on a small canvas a fixed width would step.
  float w = clamp(fwidth(e) * (0.75 + 0.7 * focus), (length(lv.gb) + 0.22 / fine) / (px.y * view.y) * 0.5, 0.12);
  if (rim.a > 0.0) { o = vec4(rim.rgb * flick, 1.0); return; }
  float open = smoothstep(-w, w, e);
  open *= open; // the lamp outshines the film: equal parts would look like all lamp, and step

  /* The bare lamp, with a little smoke in front of it. */
  float smoke = textureLod(noise, b * vec2(aspect, 0.7) * 0.3 + vec2(fog.g * 0.1, clock * 0.22), 2.0).r;
  vec3 bare = bulb(uv) * (1.0 - 0.3 * smoothstep(0.35, 0.8, smoke));
  if (open >= 1.0) { o = vec4(bare * flick, 1.0); return; }

  /* What the lens throws on the screen: the picture, bent by every blister, softer the hotter it is. */
  vec2 seen = q + g - b + n * fine * vec2(1.0 / aspect, 1.0) * 1.1;
  float line = on > 0.0 ? smoothstep(0.0, 0.004 + focus * 0.02, min(seen.y, 1.0 - seen.y)) : 1.0;
  vec3 c = soft(seen, focus * (0.006 + 0.022 * warm));
  c *= line;
  float bright = dot(c, vec3(0.2126, 0.7152, 0.0722));

  /* Emulsion: dyes go first, then the gelatine browns, then it is char. */
  float cook = smoothstep(-0.27, -0.05, s + (fog.b - 0.5) * 0.05 + (fog.r - 0.5) * 0.2);
  vec3 melted = amber * (0.10 + 0.75 * bright + 0.55 * thin);
  c = mix(c, melted, smoothstep(0.25, 0.85, cook));
  float dens = cook * (1.2 + 2.6 * cook) * (1.0 - 0.6 * thin);
  c *= exp(-dens * (1.0 - mix(vec3(0.97, 0.86, 0.62), sqrt(amber) * 0.9, smoothstep(0.1, 0.6, cook)))); // straw, amber, brown
  // The walls of a blister bend the light out of the lens: dark ring, and a bright crescent on the far side.
  float wallA = onA * (1.0 - smoothstep(0.0, 0.34, inA)), wallB = onB * (1.0 - smoothstep(0.0, 0.5, inB));
  c *= 1.0 - 0.8 * wallA - 0.6 * wallB * (1.0 - wallA);
  float cres = pow(max(0.0, dot(n, -out1) * 1.1 + 0.05), 3.0);
  c += lamp * mix(vec3(1.0), amber, 0.5) * cres * 2.2 * (onA + onB * 0.5) * (1.0 - 0.5 * cook);

  float chr = smoothstep(-0.13 - w, -0.02, e);
  c *= 1.0 - 0.97 * chr;
  // The very edge is thin enough to glow through.
  float ember = smoothstep(-0.02 - w, -0.004, e) * (1.0 - open);
  c += amber * lamp * ember * 1.3;
  c = mix(c, c * (1.0 + 0.22 * warm), 1.0 - cook);

  c += lamp * lines(p) * scratch * on * 0.35 * (0.2 + bright) * (1.0 - open);
  c = mix(max(c, 0.0), bare, open);
  o = vec4(c * flick, 1.0);
}`;

/** The strip on the move: leader, frame lines, holes, pictures, smeared along the strip while the shutter is open. */
export const burnRunFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D one, two, word;
uniform float smear, focus, flick, on, burnt, cue, held;
uniform int taps;
uniform vec3 mark, char1;
${glslKit}${burnStripKit}
/* A line as thick as 2a, already smeared by 2s: what is left between two samples of the exposure. */
float drawn(float d, float a, float s) {
  float lo = min(a, s), hi = max(a, s);
  return clamp((a + s - abs(d)) / (2.0 * lo), 0.0, 1.0) * min(1.0, a / hi);
}
vec3 at(vec2 p, float lod, float gap) {
  vec4 rim = border(p, focus * 0.1, uv);
  if (rim.a > 0.0) return rim.rgb;
  float f = floor(p.y / PITCH + (PITCH - 1.0) * 0.5 / PITCH);
  vec2 q = vec2(p.x, p.y - f * PITCH);
  float line = on > 0.0 ? smoothstep(-0.001, 0.004, min(q.y, 1.0 - q.y)) : 1.0;
  vec3 c;
  vec2 m = (q - 0.5) * vec2(aspect, 1.0);
  if (burnt > 0.5) { // what the gate has left of the burnt piece: a charred fringe
    vec4 n = textureLod(noise, p * vec2(aspect, 1.0) * 0.8, 0.0);
    float d = min(min(p.x, 1.0 - p.x) * aspect, held * PITCH + 1.0 - p.y) + 0.10 * (n.b - 0.56) + 0.06 * (n.r - 0.5);
    float hole = smoothstep(0.0, 0.006, d);
    vec3 bare = bulb(uv);
    if (d > 0.006) return bare;
    if (d > -0.05) return bare * hole + (1.0 - hole) * char1 * smoothstep(-0.012, 0.0, d);
  }
  if (f < 0.5) c = toLinear(textureLod(one, q, lod).rgb);
  else if (f > 4.5) c = toLinear(textureLod(two, q, lod).rgb);
  else if (f < 1.5) c = lamp * 1.5 * (0.55 + 0.5 * textureLod(noise, q * 0.7, 0.0).g);
  else if (f > 2.5 && f < 3.5) c = mark * 1.25 * (1.0 - textureLod(word, q, lod * 0.6).r);
  else { // framing chart
    float r = length(m), short1 = min(aspect, 1.0);
    float thin = 0.75 / (px.y * view.y);
    float ring = drawn(r - short1 * 0.4, 0.0035, max(thin, gap * abs(m.y) / max(r, 0.01)));
    float cross1 = max(drawn(m.x, 0.0028, thin), drawn(m.y, 0.0028, max(thin, gap)));
    c = f > 3.5 ? lamp * max(ring, cross1) : vec3(0.0);
  }
  c += lamp * lines(p) * scratch * on * (0.12 + 0.3 * c);
  return max(c, 0.0) * line;
}
void main() {
  vec2 p = onStrip(uv);
  float n = float(taps), lod = max(0.0, -log2(view.y) - 0.4) + focus * 2.5 + (smear > 0.0 ? max(0.0, log2(smear * PITCH * px.y / n) * 0.7) : 0.0);
  vec3 c = vec3(0.0);
  float gap = smear * PITCH / n * 0.5;
  for (int i = 0; i < 16; i++) {
    if (i >= taps) break;
    c += at(p + vec2(0.0, ((float(i) + 0.5) / n - 0.5) * smear * PITCH), lod, gap);
  }
  c /= n;
  /* Cue mark: a hole punched in the corner of the picture. */
  if (cue > 0.0) {
    vec2 d = (vec2(p.x, fract(p.y / PITCH) * PITCH) - vec2(1.0 - 0.075 * min(1.0, 1.0 / aspect) - 0.01, 0.09)) * vec2(aspect, 1.0) / (0.026 * vec2(1.25, 1.0));
    float r = length(d) + (textureLod(noise, d * 0.03, 0.0).b - 0.5) * 0.3, w = 1.2 / (0.026 * px.y);
    c = mix(c, vec3(0.0), (1.0 - smoothstep(1.35 - w, 1.35 + w, r)) * cue);
    c = mix(c, lamp * 2.4, (1.0 - smoothstep(1.0 - w, 1.0 + w, r)) * cue);
  }
  o = vec4(c * flick, 1.0);
}`;

/** Second half of the smear: fills the gaps the first one left. */
export const burnFillFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 dir; uniform int taps; out vec4 o;
void main() {
  vec4 s = vec4(0.0); float n = float(taps);
  for (int i = 0; i < 12; i++) { if (i >= taps) break; s += textureLod(src, uv + dir * ((float(i) + 0.5) / n - 0.5), 0.0); }
  o = s / n;
}`;

/** Light that spills: first only what is brighter than the picture may be, then ever wider. */
export const burnSpillFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 dir; uniform float pick; out vec4 o;
void main() {
  vec3 s = vec3(0.0); float t = 0.0;
  for (int i = -4; i <= 4; i++) {
    float k = float(i), w = exp(-k * k * 0.16);
    vec3 c = textureLod(src, uv + dir * k, 0.0).rgb;
    s += w * mix(c, max(c - 0.9, 0.0), pick); t += w;
  }
  o = vec4(s / t, 1.0);
}`;

export const burnOutFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src, spill1, spill2; uniform float spill; uniform vec3 tint; out vec4 o;${glslKit}
void main() {
  vec3 c = textureLod(src, uv, 0.0).rgb;
  if (spill > 0.0) c += (textureLod(spill1, uv, 0.0).rgb * 0.2 + textureLod(spill2, uv, 0.0).rgb * 0.36 * tint) * spill;
  o = vec4(min(toSrgb(c) + dither(gl_FragCoord.xy) * min(1.0, spill * 4.0), 1.0), 1.0);
}`;

/** Nothing is happening: the picture, untouched. */
export const burnPlainFrag = `#version 300 es
precision highp float; uniform sampler2D src; uniform vec2 full; out vec4 o;
void main() { o = vec4(textureLod(src, vec2(gl_FragCoord.x, full.y - gl_FragCoord.y) / full, 0.0).rgb, 1.0); }`;
