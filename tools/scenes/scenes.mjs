/** What stands in front of the camera, one entry a photograph. Lengths are metres unless `unit` says otherwise. */

/** Bumps the normal by the slope of a height, written as an expression of the point q. */
const bump = (height, e, k) => `{ float e = ${e}; vec3 q = p; float h0 = ${height}; vec3 g3; q = p + vec3(e, 0.0, 0.0); g3.x = ${height}; q = p + vec3(0.0, e, 0.0); g3.y = ${height}; q = p + vec3(0.0, 0.0, e); g3.z = ${height}; g3 = (g3 - h0) / e; n = normalize(n - (g3 - n * dot(g3, n)) * ${k}); }`;

/** A cup on its saucer beside a stack of plates, standing on y = 0. */
const CHINA = `
float shell(vec2 q, float r, float w) { return abs(q.x - r) - w; }
float plate(vec3 p, float R) {
  float r = length(p.xz), u = clamp((r / R - 0.6) / 0.4, 0.0, 1.0);
  float y = 0.004 + R * 0.17 * u * u * (1.6 - 0.6 * u);
  float d = length(vec2(max(r - R, 0.0), 0.0)) + 0.0;
  d = r > R ? length(vec2(r - R, p.y - (0.004 + R * 0.17))) : abs(p.y - y) * 0.85;
  return d - 0.0017;
}
float cup(vec3 p) {
  float r = length(p.xz), y = p.y;
  float R = 0.0255 + 0.0205 * (1.0 - pow(1.0 - clamp(y / 0.068, 0.0, 1.0), 2.6));
  float wall = max(abs(r - R + 0.0014) - 0.0014, abs(y - 0.036) - 0.032) * 0.7;
  float base = max(r - R, abs(y - 0.006) - 0.003) * 0.7;
  float d = min(wall, base) - 0.0004;
  vec2 o = p.xy - vec2(0.047, 0.037); o.x -= 0.25 * o.y;
  vec2 h = vec2(length(o * vec2(1.0, 0.8)) - 0.0165, p.z);
  float handle = max(length(h * vec2(1.0, 0.6)) - 0.0027, R - 0.002 - r) * 0.8;
  return smin(d, handle, 0.004);
}
float china(vec3 p) {
  if (box(p - vec3(0.0, 0.06, 0.0), vec3(0.24, 0.07, 0.16), 0.0) > 0.03) return box(p - vec3(0.0, 0.06, 0.0), vec3(0.24, 0.07, 0.16), 0.0) + 0.01;
  float d = 1e3;
  vec3 a = p - vec3(-0.11, 0.0, 0.0);
  for (int i = 0; i < 6; i++) { float f = float(i); d = min(d, plate(a - vec3(0.0012 * sin(f * 2.1), 0.0062 * f, 0.0015 * cos(f * 3.7)), 0.092)); }
  vec3 c = p - vec3(0.115, 0.0, 0.03);
  d = min(d, plate(c, 0.066));
  c.xz = rot(-0.65) * c.xz;
  return min(d, cup(c - vec3(0.0, 0.0062, 0.0)));
}`;

export const SCENES = {
  still: {
    spp: 28,
    // A ball on a slope. Nothing holds it.
    cam: { at: [0.25, 1.25, 6.6], to: [0.25, 1.25, 0], mm: 60, f: 11, focus: 6.3 },
    sun: { dir: [-0.85, 0.3, 0.6], power: 7, soft: 0.45 },
    far: 30, bounces: 5, eps: 0.0004,
    film: { exposure: 0.6, contrast: 2.3, white: 0.97, grain: 0.03 },
    glsl: `
float wedge(vec3 p) {
  float s = dot(p - vec3(-0.8, 1.12, 0.0), normalize(vec3(0.42, 1.0, 0.0)));
  return max(max(s, abs(p.z) - 0.55), -0.8 - p.x) - 0.006;
}
const vec3 B = vec3(0.055, 1.198, 0.0);
float map(vec3 p) {
  float d = min(p.y, p.z + 1.3);
  d = min(d, wedge(p));
  return min(d, length(p - B) - 0.40);
}
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  float g = fbm(p * 3.0);
  bool ball = length(p - B) < 0.41;
  m.albedo = ball ? 0.8 : 0.5 + 0.14 * (g - 0.5);
  m.rough = 0.75;
  ${bump('fbm(q * 26.0)', '0.004', '(ball ? 0.0008 : 0.002)')}
}
float sky(vec3 d, bool seen) { return 0.08 + 0.22 * max(0.0, d.y) + 0.2 * max(0.0, d.z) * max(0.0, d.y); }`,
  },
  plates: {
    spp: 28, size: '1840x1150',
    cam: { at: [-2.6, 1.55, 4.4], to: [0.35, 0.72, 0], mm: 70, f: 8, focus: 4.6 },
    sun: { dir: [-0.75, 0.62, 0.05], power: 5, soft: 2.2 },
    far: 40, bounces: 5, eps: 0.0003,
    film: { exposure: 0.36, contrast: 1.95, white: 0.96, grain: 0.026 },
    glsl: `
float one(vec3 p, float i) {
  vec3 q = p - vec3(0.25 * sin(i * 2.4) * hash1(vec2(i, 3.0)) + 0.1, i * 0.082 + 0.041, 0.12 * cos(i * 1.7));
  q.xz = rot(0.11 * sin(i * 4.1 + 1.0)) * q.xz;
  return box(q, vec3(1.15, 0.036, 0.72), 0.004);
}
float map(vec3 p) {
  float d = min(p.y, length(vec2(min(p.z + 1.5, 0.0), min(p.y - 2.5, 0.0))) * -1.0 + 2.5);
  float i = clamp(floor(p.y / 0.082), 2.0, 8.0);
  float b = box(p - vec3(0.1, 0.45, 0.0), vec3(1.55, 0.45, 1.05), 0.0);
  if (b > 0.1) return min(d, b);
  for (int k = -2; k < 3; k++) d = min(d, one(p, i + float(k)) * 0.9);
  return min(d, 0.15);
}
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  if (p.z < -1.4 || box(p - vec3(0.1, 0.46, 0.0), vec3(1.6, 0.46, 1.1), 0.0) > 0.0 || p.y < 0.003) { m.albedo = 0.82; m.rough = 0.8; return; }
  float i = floor(p.y / 0.082);
  bool top = abs(n.y) > 0.7;
  vec3 o = p + i * 7.7;
  float scale = fbm(o * vec3(2.0, 1.0, 2.0)), scratch = noise(vec3(o.x * 3.0, i, o.z * 160.0));
  m.metal = 1.0;
  if (top) { m.f0 = 0.3 + 0.35 * scale; m.rough = 0.42 + 0.2 * scale - 0.1 * scratch; ${bump('fbm(q * vec3(40.0))', '0.002', '0.0006')} }
  else { m.f0 = 0.62; m.rough = 0.36; float a = p.x + p.z; ${bump('noise(vec2((q.x + q.z) * 180.0, q.y * 14.0 + i * 9.0)) + 0.6 * noise(vec2((q.x + q.z) * 60.0, i))', '0.0008', '0.0009')} }
}
float sky(vec3 d, bool seen) {
  float k = smoothstep(0.55, 0.75, d.y) * 2.2 + smoothstep(0.1, 0.5, -d.x) * smoothstep(-0.1, 0.3, d.y) * 1.8;
  return 0.25 + k;
}`,
  },
  dunes: {
    spp: 16,
    cam: { at: [0, 34, 0], to: [10, 8, -90], mm: 70 },
    sun: { dir: [-0.9, 0.3, -0.25], power: 7, soft: 0.3 },
    far: 900, bounces: 3, eps: 0.002, steps: 260,
    film: { exposure: 0.92, contrast: 2.1, white: 0.95, grain: 0.028 },
    glsl: `
float ridge(float u, float c) { u = fract(u); return u < c ? (1.0 - cos(PI * pow(u / c, 1.15))) * 0.5 : 1.0 - (u - c) / (1.0 - c); }
float land(vec2 p) {
  float w = noise(p * 0.018) * 26.0 + noise(p * 0.05 + 4.0) * 6.0;
  float a = ridge((p.x + p.y * 0.35 + w) / 52.0, 0.7);
  float b = ridge((p.x * 0.9 - p.y * 0.3 + w * 0.7 + 11.0) / 23.0, 0.68);
  float s = 0.55 + 0.75 * noise(p * 0.012 + 2.0);
  return a * 10.5 * s + b * 2.6 * (1.0 - a) * s + noise(p * 0.03) * 3.0;
}
float map(vec3 p) { return (p.y - land(p.xz)) * 0.55; }
float rip(vec2 p) { float w = noise(p * 0.35) * 2.2 + noise(p * 1.3) * 0.5; float u = (p.x + p.y * 0.25) * 4.2 + w * 3.0; return sin(u + 0.6 * sin(u)) * 0.5 * (0.5 + noise(p * 0.2)) ; }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  m.albedo = 0.42; m.rough = 0.9; m.f0 = 0.03;
  float k = 0.034 * exp(-t / 70.0) * smoothstep(0.72, 0.92, n.y);
  ${bump('rip(q.xz)', '0.03', 'k')}
  ${bump('noise(q * 30.0)', '0.01', '0.004 * exp(-t / 14.0)')}
  float h = 1.0 - exp(-t / 900.0);
  m.albedo *= 1.0 - h; m.glow = h * 0.25;
}
float sky(vec3 d, bool seen) { return seen ? mix(0.2, 0.05, smoothstep(0.0, 0.4, d.y)) : 0.16; }`,
  },
  colonnade: {
    spp: 32,
    cam: { at: [-0.55, 1.5, 0], to: [-0.55, 1.5, -10], mm: 30, shift: [0.0, 0.1] },
    sun: { dir: [0.78, 0.56, -0.3], power: 9, soft: 0.27 },
    far: 80, bounces: 5, eps: 0.0006, steps: 200,
    film: { exposure: 0.8, contrast: 1.9, white: 0.97, grain: 0.028 },
    glsl: `
float map(vec3 p) {
  float d = min(p.y, p.x + 2.1);
  d = min(d, box(p - vec3(-1.0, 5.4, -20.0), vec3(3.3, 0.5, 30.0), 0.01));
  float k = clamp(round((p.z + 1.6) / 2.6), -13.0, 1.0);
  d = min(d, box(p - vec3(1.9, 2.5, k * 2.6 - 1.6), vec3(0.34, 2.6, 0.34), 0.012));
  return min(d, p.z + 38.0);
}
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  float g = fbm(p * vec3(1.1, 0.5, 1.1));
  m.albedo = 0.4 + 0.25 * (g - 0.5); m.rough = 0.7;
  if (p.y < 0.01) { vec2 q = p.xz / 1.3; vec2 f = abs(fract(q) - 0.5); m.albedo = 0.3 + 0.1 * hash1(floor(q)) + 0.12 * (g - 0.5); m.rough = 0.38; if (max(f.x, f.y) > 0.4965) m.albedo *= 0.35; }
  else if (abs(n.x) > 0.6 && p.x < 0.0) { vec2 q = vec2(p.z / 2.6 + 0.12, p.y / 1.3); vec2 f = abs(fract(q) - 0.5); if (f.x > 0.4975 || f.y > 0.495) m.albedo *= 0.4; vec2 c = (fract(q * vec2(2.0, 1.0)) - 0.5) * 1.3; if (length(c) < 0.022) m.albedo *= 0.25; }
  ${bump('fbm(q * 9.0)', '0.01', '0.006')}
}
float sky(vec3 d, bool seen) { return 0.5 + 0.4 * max(0.0, d.y); }`,
  },
  road: {
    spp: 20,
    cam: { at: [0.2, 2.1, 0], to: [0, 1.75, -40], mm: 85, shift: [0, 0.17] },
    sun: { dir: [0.62, 0.55, 0.3], power: 6, soft: 0.3 },
    far: 9000, bounces: 3, eps: 0.0008, steps: 320,
    film: { exposure: 0.55, contrast: 2.2, white: 0.96, grain: 0.028 },
    glsl: `
float roll(float z) { return -4.5 * (1.0 - cos(z / 62.0)) * smoothstep(0.0, 160.0, z) * 0.8 + 7.0 * (1.0 - cos(z / 190.0)) * smoothstep(100.0, 700.0, z) - z * 0.004; }
float land(vec2 p) {
  float z = -p.y, s = smoothstep(4.0, 26.0, abs(p.x));
  float y = roll(z) - 0.45 * smoothstep(3.7, 6.5, abs(p.x));
  y += s * (noise(p * 0.04) - 0.4) * 2.2;
  if (z > 24.0 && z < 700.0) {
    float bush = max(0.0, noise(p * 0.62) - 0.66 + 0.05 * (noise(p * 3.1) - 0.5)) * smoothstep(6.0, 9.0, abs(p.x)) * smoothstep(24.0, 40.0, z);
    if (bush > 0.0) y += min(bush * 9.0, 0.55 + bush) * (0.55 + 0.7 * noise(p * 5.0)) + 0.12 * noise(p * 17.0) * exp(-z / 90.0);
  }
  if (z > 1500.0) { float r = fbm(p * 0.0011 + 3.0); y += smoothstep(1800.0, 4500.0, z) * (pow(r, 1.6) * 1100.0 - 130.0) * (0.45 + 0.9 * smoothstep(0.0, 2200.0, abs(p.x + 300.0))); }
  return y;
}
float map(vec3 p) { return (p.y - land(p.xz)) * 0.6; }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  float z = -p.z, x = abs(p.x), px = t * 0.0006;
  float g = noise(p.xz * 0.5), f = noise(p * 40.0);
  m.albedo = 0.34 + 0.16 * (noise(p.xz * 3.0) - 0.5) + 0.1 * (g - 0.5); m.rough = 0.95; m.f0 = 0.02;
  if (noise(p.xz * 0.62) > 0.655 && x > 6.0 && z > 24.0 && z < 700.0) m.albedo = 0.05 + 0.16 * fbm(p * 7.0);
  else m.albedo += 0.2 * (noise(p * 13.0) - 0.5) * exp(-z / 60.0);
  float road = 1.0 - smoothstep(3.55 - px, 3.6 + px + 0.12 * noise(p.xz * 3.0), x);
  float tar = 0.075 + 0.07 * (fbm(p * 16.0) - 0.45) + 0.035 * f + 0.03 * noise(vec2(p.x * 2.5, p.z * 0.03)) + 0.035 * exp(-pow((x - 1.75) / 0.5, 2.0));
  float line = (1.0 - smoothstep(0.06, 0.06 + px + 0.01, abs(x - 3.25))) + (1.0 - smoothstep(0.07, 0.07 + px + 0.01, x)) * step(fract(z / 12.0), 0.3);
  tar = mix(tar, 0.7, clamp(line, 0.0, 1.0) * (0.75 + 0.25 * f));
  m.albedo = mix(m.albedo, tar, z < 1300.0 ? road : 0.0);
  ${bump('noise(q * 22.0)', '0.01', '0.012 * exp(-t / 20.0)')}
  float h = 1.0 - exp(-t / 5200.0);
  m.albedo *= 1.0 - h; m.glow = h * 1.25;
}
float sky(vec3 d, bool seen) { return mix(1.35, 0.72, smoothstep(0.0, 0.5, d.y)); }`,
  },
  moon: {
    spp: 8,
    cam: { at: [0, 0, 9], to: [0, 0, 0], mm: 120 },
    sun: { dir: [-0.93, 0.25, 0.16], power: 8, soft: 0.27 },
    far: 20, bounces: 1, eps: 0.00018, steps: 200, size: '1700x1700',
    film: { exposure: 0.55, contrast: 1.6, falloff: 0.1, white: 0.95 },
    glsl: `
float pits(vec3 p, float f, float dens) {
  vec3 q = p * f, i = floor(q - 0.5); float h = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 c = i + vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2));
    vec3 r = hash3(c + f * 3.1);
    if (r.z * 7.0 - floor(r.z * 7.0) > dens) continue;
    float R = 0.09 + 0.38 * r.x * r.x * r.x;
    float d = length(q - c - 0.5 - (r - 0.5) * 0.5) / R;
    if (d > 2.2) continue;
    float bowl = d < 1.0 ? max(-1.0, (d * d - 1.0) * 1.5) : 0.0;
    float rim = exp(-pow((d - 1.0) / (d < 1.0 ? 0.12 : 0.38), 2.0)) * 0.42;
    float peak = R > 0.32 ? 0.5 * exp(-d * d * 60.0) : 0.0;
    h += (bowl + rim + peak) * R * 0.2;
  }
  return h / f;
}
float land(vec3 p) {
  float mare = smoothstep(0.44, 0.52, fbm(p * 1.5 + 4.0));
  float k = 1.0 - 0.8 * mare;
  float h = pits(p, 3.1, 0.35) + pits(p.zxy + 3.0, 6.1, 0.8) * k + pits(p.yzx, 11.0, 0.95) * k + pits(p.xzy, 19.0, 0.95) * k + pits(p, 34.0, 0.95) * (0.3 + 0.7 * k) + pits(p.zyx, 61.0, 0.8);
  return h + (fbm(p * 5.0) - 0.5) * 0.022 * k + (fbm(p * 24.0) - 0.5) * 0.006 * k;
}
float map(vec3 p) { float r = length(p); if (r > 1.06) return r - 1.045; return (r - 1.0 - land(p / r)) * 0.6; }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  vec3 d = normalize(p);
  float mare = smoothstep(0.43, 0.53, fbm(d * 1.5 + 4.0) + 0.12 * (fbm(d * 9.0) - 0.5));
  m.albedo = mix(0.46, 0.13, mare) + 0.14 * (fbm(d * 14.0) - 0.5); m.rough = 1.0; m.f0 = 0.0;
}
float sky(vec3 d, bool seen) { return 0.0; }`,
  },
  cloth: {
    spp: 26, size: '1840x1150',
    cam: { at: [0, 1.16, 3.0], to: [0, 0.74, 0], mm: 98, f: 11, focus: 2.7 },
    sun: { dir: [-0.86, 0.42, 0.42], power: 5.5, soft: 1.0 },
    far: 14, bounces: 6, eps: 0.0002, steps: 220,
    film: { exposure: 0.8, contrast: 1.9, white: 0.96, grain: 0.026 },
    glsl: `${CHINA}
float cloth(vec3 p) {
  float r = length(p.xz), a = atan(p.z, p.x), drop = clamp(0.75 - p.y, 0.0, 0.8);
  // Folds start as one crease where the cloth leaves the table and open as they fall; some never open.
  float w = a * 13.0 + 0.7 * sin(a * 2.0 + 0.7) + 0.6 * sin(a * 5.0 + 2.0) + drop * 0.7 * sin(a * 3.0);
  float k = 0.72 + 0.3 * sin(a * 4.0 + 1.0) + 0.22 * sin(a * 9.0 + 0.4);
  float s = cos(w) + 0.28 * cos(2.0 * w) + 0.05 * cos(3.0 * w);
  float A = 0.058 * k * smoothstep(-0.03, 0.42, drop);
  float R = 0.40 + 0.05 * drop + A * s + 0.018 * smoothstep(0.1, 0.7, drop) * sin(a * 3.0 + 1.0) + 0.004 * smoothstep(0.02, 0.3, drop) * sin(a * 23.0 + drop * 6.0);
  vec2 q = vec2(r - R, p.y - 0.75) + 0.012;
  return (min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - 0.012) * 0.45;
}
float map(vec3 p) {
  float d = min(p.y, p.z + 1.9);
  d = min(d, cloth(p));
  return min(d, china((p - vec3(0.0, 0.7505, 0.12)) * 0.85) / 0.85);
}
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  m.rough = 0.85; m.albedo = 0.78;
  if (p.y < 0.002 || p.z < -1.89) { m.albedo = 0.4; return; }
  if (china((p - vec3(0.0, 0.7505, 0.12)) * 0.85) < 0.0012) { m.albedo = 0.8; m.rough = 0.16; return; }
  ${bump('fbm(q * 24.0)', '0.0012', '0.0011')}
}
float sky(vec3 d, bool seen) { return 0.12 + 0.3 * max(0.0, d.y) + 0.9 * smoothstep(0.1, 0.8, -d.x) * smoothstep(-0.1, 0.4, d.y); }`,
  },
  china: {
    spp: 72, size: '1840x1150',
    cam: { at: [0.02, 0.2, 0.95], to: [0.02, 0.06, 0], mm: 82, f: 16, focus: 0.93 },
    sun: { dir: [-0.86, 0.4, -0.12], power: 7, soft: 1.2 },
    far: 8, bounces: 6, eps: 0.0001, steps: 220,
    film: { exposure: 0.62, contrast: 1.5, white: 0.97 },
    glsl: `${CHINA}
float map(vec3 p) { return min(max(p.y, -0.42 - p.z), china(p)); }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  if (p.y < 0.0003) {
    m.albedo = 0.03; m.rough = 0.3 + 0.15 * fbm(p.xz * 8.0); m.f0 = 0.04;
    ${bump('fbm(vec2(q.x * 6.0, q.z * 90.0))', '0.002', '0.0012')}
    return;
  }
  m.albedo = 0.78; m.rough = 0.14;
}
float sky(vec3 d, bool seen) {
  float box1 = smoothstep(0.02, 0.06, 0.42 - abs(d.x + 0.66)) * smoothstep(0.02, 0.05, 0.36 - abs(d.y - 0.48)) * step(d.z, 0.6);
  float strip = smoothstep(0.0, 0.05, 0.12 - abs(d.x - 0.8)) * step(0.0, d.y) * step(-0.1, d.z);
  return 0.012 + box1 * 2.8 + strip * 0.9;
}`,
  },
  slab: {
    spp: 18,
    cam: { at: [-9, 1.6, 21], to: [1.5, 1.6, 0], mm: 40, shift: [0.0, 0.42] },
    sun: { dir: [-0.72, 0.6, 0.12], power: 7, soft: 0.27 },
    far: 200, bounces: 4, eps: 0.0015, steps: 200,
    film: { exposure: 0.85, contrast: 2.0, white: 0.97, grain: 0.028 },
    glsl: `
float map(vec3 p) {
  float d = p.y;
  d = min(d, box(p - vec3(6.0, 9.0, -3.0), vec3(5.0, 9.6, 5.0), 0.02));
  d = min(d, box(p - vec3(3.0, 11.0, 0.5), vec3(8.0, 2.6, 6.5), 0.02));
  d = max(d, -box(p - vec3(3.0, 11.0, 7.2), vec3(5.6, 0.35, 1.6), 0.01));
  d = min(d, box(p - vec3(-2.2, 4.2, -3.5), vec3(1.4, 4.4, 1.4), 0.02));
  return d;
}
float boards(vec3 q, vec3 n) { float v = q.y / 0.16, i = floor(v); float u = abs(n.x) > 0.6 ? q.z : q.x; float f = fract(v); float e = smoothstep(0.0, 0.08, f) * smoothstep(1.0, 0.92, f); float s = floor(u / 3.2 + hash1(vec2(i, 2.0))); return hash1(vec2(i, s)) * 0.8 + e * 0.5 + 0.35 * noise(vec2(u * 1.6 + i * 9.0, v * 9.0)); }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  m.rough = 0.85; m.f0 = 0.03;
  if (p.y < 0.01) { m.albedo = 0.14 + 0.1 * noise(p.xz * 4.0); return; }
  float u = abs(n.x) > 0.6 ? p.z : p.x, i = floor(p.y / 0.16), s = floor(u / 3.2 + hash1(vec2(i, 2.0)));
  float streak = fbm(vec2(u * 2.2, p.y * 0.16)), stain = fbm(p * 0.5);
  m.albedo = 0.36 + 0.1 * (hash1(vec2(i, s)) - 0.5) + 0.22 * (streak - 0.5) + 0.2 * (stain - 0.5);
  if (abs(n.y) < 0.5) {
    vec2 q = vec2(u / 3.2, p.y / 2.56); vec2 f = abs(fract(q) - 0.5);
    if (f.y > 0.495) m.albedo *= 0.35;
    vec3 g = n; float k = 0.012;
    ${bump('boards(q, g)', '0.008', 'k')}
  }
}
float sky(vec3 d, bool seen) { return seen ? mix(0.10, 0.035, smoothstep(0.0, 0.7, d.y)) : 0.22 + 0.25 * max(0.0, d.y); }`,
  },
  fold: {
    spp: 48,
    cam: { at: [-2.3, -2.5, 3.6], to: [0.35, 0.25, 0], mm: 62, f: 1.8, focus: 4.7, unit: 0.1, roll: -0.12 },
    far: 30, bounces: 5, eps: 0.0004, steps: 260,
    film: { exposure: 0.7, contrast: 2.2, white: 0.97, grain: 0.026 },
    glsl: `
float tri(float u) { float a = abs(fract(u) - 0.5) * 2.0; return 1.0 - sqrt((1.0 - a) * (1.0 - a) + 0.0008) - sqrt(a * a + 0.0008) + a; }
float land(vec2 p) {
  float w = 0.30 * sin(p.y * 0.9 + 0.4) + 0.05 * sin(p.y * 2.3 + 1.0);
  float u = (p.x + w) * (2.1 + 0.10 * sin(p.y * 0.7));
  return tri(u) * (0.30 + 0.07 * sin(p.y * 0.8 + p.x * 0.6)) + 0.30 * sin(p.x * 0.7 + p.y * 0.55);
}
float map(vec3 p) { return (p.z - land(p.xy)) * 0.5; }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  m.metal = 1.0; m.f0 = 0.76; m.rough = 0.34;
  ${bump('noise(vec2(q.x * 5.0, q.y * 520.0)) + 0.6 * noise(q * 5.0)', '0.0008', '0.00012')}
}
float sky(vec3 d, bool seen) {
  float key = smoothstep(0.0, 0.42, d.x - 0.1 + 0.25 * d.y) * smoothstep(0.95, 0.6, d.x);
  float rim = smoothstep(0.0, 0.12, 0.13 - abs(d.x + 0.9));
  return 0.025 + 2.4 * key * key + 0.6 * rim;
}`,
  },
  spiral: {
    spp: 30, size: '1840x1150',
    cam: { at: [1.6, 1.4, 1.2], to: [-0.3, 20, -1.1], mm: 24 },
    sun: { dir: [-0.5, 0.8, 0.2], power: 7, soft: 0.27 },
    far: 200, bounces: 7, eps: 0.001, steps: 260,
    film: { exposure: 1.15, contrast: 1.45, white: 0.97 },
    glsl: `
const float P = 3.1;
float map(vec3 p) {
  float r = length(p.xz), a = atan(p.z, p.x) / (2.0 * PI);
  float y = p.y - a * P, k = clamp(round(y / P), 1.0, 7.0);
  y -= k * P;
  vec2 q = vec2(r - 8.6, y);
  float d = box(q, vec2(3.6, 0.14), 0.02);
  d = min(d, box(q - vec2(-3.6, 0.35), vec2(0.09, 0.62), 0.02));
  d = min(d, max(11.9 - r, p.y - 23.5));
  return min(d, p.y) * 0.9;
}
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  float r = length(p.xz), a = atan(p.z, p.x);
  float g = fbm(p * vec3(0.7, 0.4, 0.7));
  m.albedo = 0.5 + 0.3 * (g - 0.5); m.rough = 0.8;
  if (abs(n.y) < 0.4 && r < 6.0) { float j = abs(fract(a * 10.0 / PI) - 0.5); if (j > 0.494) m.albedo *= 0.5; }
  if (n.y < -0.5) { float j = abs(fract(a * 10.0 / PI) - 0.5); if (j > 0.492) m.albedo *= 0.55; m.albedo *= 0.9 + 0.2 * noise(vec2(r * 7.0, floor(a * 10.0 / PI))); }
  ${bump('fbm(q * 5.0)', '0.02', '0.01')}
}
float sky(vec3 d, bool seen) { return 1.5 * smoothstep(0.0, 0.4, d.y); }`,
  },
  bore: {
    spp: 28, size: '2560x1347', q: 0.72,
    // One hole through a thick wall, square on: the camera stands up and to the left so that the far side takes the sun, and the lens is shifted to keep the hole round.
    cam: { at: [-1.8, 1.2, 9], to: [-1.8, 1.2, 0], mm: 32.83, shift: [0.865, -0.264] },
    sun: { dir: [-0.8, 0.52, 0.40], power: 7, soft: 0.35 },
    far: 60, bounces: 5, eps: 0.0004, steps: 200,
    film: { exposure: 0.88, contrast: 2.1, white: 0.97, grain: 0.024, falloff: 0.15 },
    glsl: `
float map(vec3 p) {
  float r = length(p.xy);
  vec2 q = vec2(1.0 - r, p.z) + 0.012;
  float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - 0.012;
  return min(d, p.z + 7.0);
}
float pores(vec2 p) { vec2 i = floor(p), f = fract(p) - 0.5, h = hash2(i) - 0.5; f += 0.09 * (vec2(noise(p * 9.0), noise(p * 9.0 + 31.0)) - 0.5); float k = hash1(i + 5.0), r = 0.03 + 0.07 * k * k * k; return hash1(i + 11.0) < 0.2 * smoothstep(0.4, 0.75, noise(p * 0.09 + 2.0)) ? smoothstep(r, r * 0.6, length(f - h * 0.55)) : 0.0; }
void surface(vec3 p, inout vec3 n, inout Mat m, float t) {
  if (p.z < -6.9) { m.albedo = 0.02; m.rough = 0.9; return; }
  m.rough = 0.8; m.f0 = 0.03;
  if (p.z > -0.005) {
    // The shadow of the next wall falls across this one, and in it there is no sun to draw the grain.
    float lit = smoothstep(0.05, -0.05, dot(p.xy - vec2(2.25, 0.0), normalize(vec2(0.9, 0.42))));
    m.albedo = 0.55 + 0.16 * (fbm(p.xy * 0.55 + 3.0) - 0.5) + 0.12 * (fbm(p.xy * vec2(3.0, 1.2) + 8.0) - 0.5) + 0.12 * (fbm(p.xy * 40.0) - 0.5) - 0.2 * pores(p.xy * 11.0);
    m.albedo *= mix(0.2, 1.0, lit);
    float k = 0.25 + 0.65 * lit;
    ${bump('0.035 * noise(q.xy * 0.9) + 0.008 * noise(q.xy * 3.1 + 4.0) + 0.0009 * fbm(q.xy * 80.0) - 0.004 * pores(q.xy * 11.0)', '0.002', 'k')}
  } else {
    m.albedo = (0.62 + 0.1 * (fbm(p * 7.0) - 0.5)) * mix(0.3, 1.0, smoothstep(-2.6, -0.7, p.z));
    ${bump('noise(vec2(q.z * 40.0, 1.0)) + noise(q * 30.0)', '0.003', '0.0016')}
  }
}
float sky(vec3 d, bool seen) { return 0.05 + 0.10 * max(0.0, d.y) + 0.10 * max(0.0, -d.x); }`,
  },
};
