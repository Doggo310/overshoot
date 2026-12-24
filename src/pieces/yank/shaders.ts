import { glslKit } from '../../core';

/** The sheet between the simulated points: a cubic B-spline, so folds are round however few points carry them. Flat stays exactly flat. */
const yankSurface = `
uniform sampler2D nodes;               // positions, and under them the speeds; one point of margin all round
uniform vec2 grid;                     // points across, up
uniform float moment;                  // seconds away from the simulated state
uniform int span;                      // 4 points wide; 3 are enough where a corner of the mesh sits on a simulated point
vec4 cubic(float f) {
  float g = 1.0 - f;
  return vec4(g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, 3.0 * g * g * g - 6.0 * g * g + 4.0, f * f * f) / 6.0;
}
vec4 slope(float f) {
  float g = 1.0 - f;
  return vec4(-g * g, 3.0 * f * f - 4.0 * f, -(3.0 * g * g - 4.0 * g), f * f) * 0.5;
}
vec4 arch(float f) { return vec4(1.0 - f, 3.0 * f - 2.0, 1.0 - 3.0 * f, f); }
void surface(vec2 at, out vec3 p, out vec3 du, out vec3 dv, out vec3 speed, out vec3 bend) {
  vec2 cell = span < 4 ? floor(at + 0.01) : min(floor(at), grid - 2.0), f = at - cell;
  ivec2 c = ivec2(cell);
  int down = int(grid.y) + 2;
  vec4 wx = cubic(f.x), wy = cubic(f.y), sx = slope(f.x), sy = slope(f.y), ax = arch(f.x), ay = arch(f.y);
  p = du = dv = bend = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    if (i >= span || j >= span) continue;
    vec3 q = texelFetch(nodes, c + ivec2(i, j), 0).xyz;
    p += q * (wx[i] * wy[j]);
    du += q * (sx[i] * wy[j]);
    dv += q * (wx[i] * sy[j]);
    bend += q * (ax[i] * wy[j] + wx[i] * ay[j]);
  }
  speed = mix(mix(texelFetch(nodes, c + ivec2(1, 1 + down), 0).xyz, texelFetch(nodes, c + ivec2(2, 1 + down), 0).xyz, f.x),
              mix(texelFetch(nodes, c + ivec2(1, 2 + down), 0).xyz, texelFetch(nodes, c + ivec2(2, 2 + down), 0).xyz, f.x), f.y);
  p += speed * moment;
}
`;

/* Satin: long floats of yarn lie side by side, so a highlight is stretched across them. Two lobes in one go. */
const yankSatin = `
vec2 satin(vec3 N, vec3 T, vec3 V, vec3 L, vec2 tight) {
  vec3 H = normalize(L + V);
  float th = dot(T, H), nh = dot(N, H);
  if (nh <= 0.0) return vec2(0.0);
  return exp2(tight * (log2(max(1.0 - th * th, 1e-5)) + 0.16 * log2(nh))) * smoothstep(-0.02, 0.35, dot(N, L));
}
`;

export const yankVert = `#version 300 es
layout(location = 0) in vec2 at;
uniform vec3 lens;                     // half width and height of the table, distance of the camera
uniform vec3 toLight;
out vec3 pos, nrm, warp;
out vec2 uv;
out float bow;
out float still;                       // the highlight a flat sheet would have here: it is part of the print
${yankSurface}${yankSatin}
void main() {
  vec3 p, du, dv, speed, bend;
  surface(at, p, du, dv, speed, bend);
  nrm = normalize(cross(du, dv) + vec3(0.0, 0.0, 1e-9));
  warp = du;
  bow = 0.62 * dot(bend, nrm) / length(du);    // how hollow the cloth is here
  pos = p;
  uv = at / (grid - 1.0);
  vec2 lie = satin(vec3(0.0, 0.0, 1.0), vec3(1.0, 0.0, 0.0), normalize(vec3(0.0, 0.0, lens.z) - p), toLight, vec2(90.0, 12.0));
  still = lie.x * 0.75 + lie.y * 0.26;
  float far = lens.z - p.z;
  gl_Position = vec4(p.xy / lens.xy * lens.z, (far - 0.4) * 0.5 , far);
}`;

/** How fast the picture of the sheet moves, for the blur between two moments: stage widths and heights per second. */
export const yankRushVert = `#version 300 es
layout(location = 0) in vec2 at;
uniform vec3 lens;
out vec2 rush;
${yankSurface}
void main() {
  vec3 p, du, dv, speed, bend;
  surface(at, p, du, dv, speed, bend);
  float far = lens.z - p.z;
  rush = (speed.xy + p.xy * speed.z / far) / lens.xy * lens.z / far * 0.5;
  gl_Position = vec4(p.xy / lens.xy * lens.z, (far - 0.4) * 0.5, far);
}`;
export const yankRushFrag = `#version 300 es
precision highp float;
in vec2 rush;
out vec4 o;
void main() { o = vec4(clamp(rush, -40.0, 40.0), 0.0, 1.0); }`;

/** The same sheet seen from the light: where on the table its shadow falls, and from how high. */
export const yankCastVert = `#version 300 es
layout(location = 0) in vec2 at;
uniform vec3 toLight;
uniform vec4 field;                    // half size of the map
out float high;
${yankSurface}
void main() {
  vec3 p, du, dv, speed, bend;
  surface(at, p, du, dv, speed, bend);
  high = p.z;
  gl_Position = vec4((p.xy - toLight.xy / toLight.z * p.z) / field.xy, clamp(-p.z * 0.4, -1.0, 1.0), 1.0);
}`;
export const yankCastFrag = `#version 300 es
precision highp float;
in float high;
out vec4 o;
void main() { float h = max(high, 0.0); o = vec4(1.0, h, h * h, 1.0); }`;

export const yankBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 dir;
out vec4 o;
void main() {
  vec4 c = texture(src, uv) * 0.2;
  c += (texture(src, uv + dir) + texture(src, uv - dir)) * 0.18;
  c += (texture(src, uv + dir * 2.0) + texture(src, uv - dir * 2.0)) * 0.12;
  c += (texture(src, uv + dir * 3.0) + texture(src, uv - dir * 3.0)) * 0.07;
  c += (texture(src, uv + dir * 4.0) + texture(src, uv - dir * 4.0)) * 0.03;
  o = c;
}`;

export const yankFrag = `#version 300 es
precision highp float;
in vec3 pos, nrm, warp;
in vec2 uv;
in float bow, still;
uniform sampler2D print, near1, near2, near3;
uniform vec3 toLight, lining, lens;
uniform vec4 field;
uniform float sheen, shade, threads;
uniform vec3 fingers;                  // the pinched place on the cloth, and how tight it is held
uniform vec2 size;
out vec4 o;
${glslKit}
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 a = fract(vec4(i.x, i.x + 1.0, i.x, i.x + 1.0) * 0.1031), b = fract(vec4(i.y, i.y, i.y + 1.0, i.y + 1.0) * 0.1031);
  vec4 d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
  vec4 h = fract((a + b + d * 2.0) * (a + d));
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
${yankSatin}void main() {
  bool back = !gl_FrontFacing;
  vec3 N = normalize(nrm);
  if (back) N = -N;
  /* Close to the fingers the folds are finer than the simulation can carry: they run straight to the pinch. */
  vec2 ray = (uv - 0.5) * size - fingers.xy;
  float r = length(ray), pleat = fingers.z > 0.0 && r < 0.6 ? max(fingers.z * smoothstep(0.012, 0.07, r) * exp(-r * 6.0) - 0.03, 0.0) : 0.0;
  if (pleat > 0.0) {
    float a = atan(ray.y, ray.x) * 9.0, e = 0.05, far = log(r + 0.03) * 1.3;
    float h0 = grain(vec2(a - e, far) + 40.0) + 0.5 * grain(vec2((a - e) * 2.3, far) + 9.0), h1 = grain(vec2(a + e, far) + 40.0) + 0.5 * grain(vec2((a + e) * 2.3, far) + 9.0);
    vec2 round = vec2(-ray.y, ray.x) / r;
    vec3 tu = normalize(warp), tv = cross(N, tu) * (back ? -1.0 : 1.0);
    N = normalize(N - (tu * round.x + tv * round.y) * (h1 - h0) / (2.0 * e) * pleat * 0.6 * (back ? -1.0 : 1.0));
  }
  /* a hem, turned over once and sewn down; at rest it lies outside what anybody looks at */
  vec2 rest = (uv - 0.5) * size, rim = 0.5 * size - abs(rest);
  float stray = smoothstep(0.0, 0.03, length(pos.xy - rest) + pos.z), edge = min(rim.x, rim.y);
  float thin = max(0.0024, 1.5 * fwidth(edge)), seam = 1.0 - 0.42 * stray * 0.0024 / thin * (1.0 - smoothstep(0.0, thin, abs(edge - 0.0115)));
  N = normalize(N + (rim.x < rim.y ? normalize(warp) * sign(rest.x) : cross(N, normalize(warp)) * sign(rest.y)) * (1.0 - smoothstep(0.0, 0.0035, edge)) * 0.7 * stray);
  vec3 V = normalize(vec3(0.0, 0.0, lens.z) - pos);
  vec3 T = normalize(warp - N * dot(warp, N));
  vec3 L = toLight, R = normalize(vec3(-toLight.x * 1.6, -toLight.y * 0.5, 0.42));

  /* what stands between this place and the light: the cloth itself */
  vec2 m = (pos.xy - L.xy / L.z * pos.z) / field.xy * 0.5 + 0.5;
  vec3 s = mix(texture(near1, m).xyz, texture(near2, m).xyz, 0.35);
  float mean = s.y / max(s.x, 1e-3), gap = mean - pos.z - 0.012, lit = 1.0;
  if (gap > 0.0) {
    // The further away what is in the way, the softer its edge.
    s = mix(s, texture(near3, m).xyz, smoothstep(0.02, 0.30, gap));
    mean = s.y / max(s.x, 1e-3);
    gap = max(mean - pos.z - 0.012, 0.0);
    float var = max(s.z / max(s.x, 1e-3) - mean * mean, 1.5e-4);
    lit = mix(1.0, smoothstep(0.08, 1.0, var / (var + gap * gap)), shade);
  }

  float hollow = bow * (back ? -1.0 : 1.0);
  float open = clamp(1.0 - 3.6 * max(hollow, 0.0) + 0.5 * min(-hollow, 0.12), 0.25, 1.06);
  float key = max(dot(N, L) + 0.16, 0.0) / 1.16, key0 = (L.z + 0.16) / 1.16;
  float sky = 0.55 + 0.45 * N.z;
  float body = (key * lit * 0.8 + sky * open * 0.2) / (key0 * 0.8 + 0.2);
  body *= mix(0.72, 1.0, open);
  body = min(body, 1.0) + max(body - 1.0, 0.0) * 0.4;       // a white print has no room above white

  /* yarn: only the highlight shows it */
  float px = fwidth(uv.y) * threads;
  float fine = 1.0 - smoothstep(0.25, 0.9, px);
  float yarn = fine > 0.0 ? mix(0.5, grain(vec2(uv.x * threads * 0.05, uv.y * threads)), fine) : 0.5;
  float tilt = smoothstep(0.0, 0.12, 1.0 - N.z), wide = tilt > 0.02 ? grain(vec2(uv.x * 7.0, uv.y * threads * 0.16)) : 0.5;
  vec3 F = normalize(T + N * ((yarn - 0.5) * 0.22 + (wide - 0.5) * 0.08) * tilt);
  vec2 two = satin(N, F, V, L, vec2(90.0, 12.0));
  float shine = max(two.x * 0.75 + two.y * 0.26 - still, 0.0) * lit;
  if (N.z < 0.999) shine += satin(N, F, V, R, vec2(34.0)).x * 0.5 * open * (1.0 - smoothstep(0.9, 0.999, N.z));

  vec3 own = back ? lining : toLinear(texture(print, vec2(uv.x, 1.0 - uv.y)).rgb);
  body *= seam;
  if (back) body *= 0.92;
  vec3 c = own * body + (own * 0.95 + 0.11) * (1.0 - 0.62 * dot(own, vec3(0.2126, 0.7152, 0.0722))) * shine * sheen;
  o = vec4(c, 1.0);
}`;

export const yankCopyFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() { o = texture(src, uv) * weight; }`;

/** The table with the shadow on it, and the cloth over it. Where neither is, the picture comes back as it was given. */
export const yankSceneFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D under, cloth, near1, near2, near3, rush;
uniform int taps;
uniform float gap;                     // seconds between two of the moments that were drawn; 0 = nothing to fill
uniform vec3 toLight, lens;
uniform vec4 field;
uniform float shade;
out vec4 o;
${glslKit}
void main() {
  vec4 c = texture(cloth, uv);
  if (gap > 0.0) {
    vec4 v = texture(rush, uv);
    vec2 way = v.a > 0.0008 ? v.xy / v.a * gap : vec2(0.0);
    vec2 px = way * vec2(textureSize(cloth, 0));
    float far = length(px);
    if (far > 0.7) {
      way *= min(1.0, 90.0 / far);
      float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
      c = vec4(0.0);
      for (int i = 0; i < 12; i++) {
        if (i >= taps) break;
        c += texture(cloth, uv + way * ((float(i) + 0.5 + jit) / float(taps) - 0.5));
      }
      c /= float(taps);
    }
  }
  vec4 b = texture(under, vec2(uv.x, 1.0 - uv.y));
  vec2 m = (uv * 2.0 - 1.0) * lens.xy / field.xy * 0.5 + 0.5;
  vec4 s1 = texture(near1, m), s2 = texture(near2, m), s3 = texture(near3, m);
  float high = s2.x > 0.004 ? s2.y / s2.x : s3.y / max(s3.x, 1e-3);
  float cover = mix(mix(s1.x, s2.x, smoothstep(0.01, 0.10, high)), s3.x, smoothstep(0.10, 0.45, high));
  float dark = cover * mix(0.80, 0.42, smoothstep(0.0, 0.7, high)) * shade;
  dark = 1.0 - (1.0 - dark) * (1.0 - 0.35 * shade * s2.x * exp(-high * 14.0));
  if (c.a < 0.002 && dark < 0.0015) { o = vec4(b.rgb, 1.0); return; }
  vec3 table = toLinear(b.rgb) * (1.0 - dark);
  o = vec4(toSrgb(c.rgb + table * (1.0 - c.a)) + dither(gl_FragCoord.xy), 1.0);
}`;

export const yankPlateFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
out vec4 o;
void main() { o = vec4(texture(src, vec2(uv.x, 1.0 - uv.y)).rgb, 1.0); }`;
