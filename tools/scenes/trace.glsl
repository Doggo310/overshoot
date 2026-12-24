#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
// A small path tracer over distance fields. One channel: this is black-and-white film.
uniform vec2 uSize;
uniform int uPass;
uniform vec3 uCam, uAim;
uniform vec4 uLens;   // focal length on a 36 mm wide frame, f-number, focus distance, metres per unit
uniform vec2 uShift;  // rise and shift of the lens, in half frames
uniform float uRoll;
uniform vec3 uSun;    // towards the sun
uniform vec2 uSunE;   // strength, angular radius
uniform float uFar;
uniform int uBounces;
out vec4 frag;

const float PI = 3.14159265;
uint seed;
float rnd() { seed = seed * 747796405u + 2891336453u; uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u; w = (w >> 22u) ^ w; return float(w >> 8u) / 16777216.0; }

float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash1(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(hash1(i), hash1(i + vec2(1.0, 0.0)), f.x), mix(hash1(i + vec2(0.0, 1.0)), hash1(i + vec2(1.0, 1.0)), f.x), f.y); }
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(hash1(i), hash1(i + o.yxx), f.x), mix(hash1(i + o.xyx), hash1(i + o.yyx), f.x), f.y),
             mix(mix(hash1(i + o.xxy), hash1(i + o.yxy), f.x), mix(hash1(i + o.xyy), hash1(i + o.yyy), f.x), f.y), f.z);
}
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return s; }
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p.yzx * 2.03 + 5.1; a *= 0.5; } return s; }
float box(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float cyl(vec3 p, float r, float h, float e) { vec2 q = vec2(length(p.xz) - r, abs(p.y) - h) + e; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - e; }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

struct Mat { float albedo, f0, rough, metal, glow; };

//SCENE  float map(vec3 p); void surface(vec3 p, inout vec3 n, inout Mat m, float t); float sky(vec3 d, bool seen);

float march(vec3 ro, vec3 rd, float far, float loose) {
  float t = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float d = map(ro + rd * t);
    if (d < loose * (EPS + t * EPS * 0.35)) return t;
    t += d;
    if (t > far) break;
  }
  return t > far ? -1.0 : t;
}
vec3 normalAt(vec3 p, float e) {
  vec2 k = vec2(1.0, -1.0);
  return normalize(k.xyy * map(p + k.xyy * e) + k.yyx * map(p + k.yyx * e) + k.yxy * map(p + k.yxy * e) + k.xxx * map(p + k.xxx * e));
}
void basis(vec3 n, out vec3 a, out vec3 b) { a = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0))); b = cross(n, a); }
vec3 around(vec3 n, float cosT, float phi) { vec3 a, b; basis(n, a, b); float s = sqrt(max(0.0, 1.0 - cosT * cosT)); return a * cos(phi) * s + b * sin(phi) * s + n * cosT; }

float trace(vec3 ro, vec3 rd) {
  float L = 0.0, thr = 1.0;
  bool seen = true;
  for (int b = 0; b < 6; b++) {
    if (b >= uBounces) break;
    float t = march(ro, rd, uFar, b == 0 ? 1.0 : 2.0);
    if (t < 0.0) { float s = sky(rd, seen); L += thr * (b > 0 ? min(s, 12.0) : s); break; }
    vec3 p = ro + rd * t;
    vec3 n = normalAt(p, EPS * (1.0 + t * 0.5));
    vec3 g = n;
    Mat m = Mat(0.5, 0.04, 0.6, 0.0, 0.0);
    surface(p, n, m, t);
    if (dot(n, rd) > 0.0) n = normalize(n - rd * dot(n, rd) * 1.02);
    L += thr * m.glow;
    float a = max(0.03, m.rough * m.rough);
    float nv = max(0.02, -dot(n, rd));
    vec3 from = p + g * EPS * (4.0 + t * 1.5);
    if (uSunE.x > 0.0) {
      vec3 l = around(uSun, 1.0 - rnd() * (1.0 - cos(uSunE.y)), rnd() * 2.0 * PI);
      float nl = dot(n, l);
      if (nl > 0.0 && dot(g, l) > 0.0) {
        vec3 h = normalize(l - rd);
        float nh = max(0.0, dot(n, h)), F = m.f0 + (1.0 - m.f0) * pow(1.0 - max(0.0, dot(h, l)), 5.0);
        float q = nh * nh * (a * a - 1.0) + 1.0, D = a * a / (PI * q * q), k = a * 0.5;
        float G = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k) * 4.0);
        float f = (1.0 - m.metal) * (1.0 - F) * m.albedo / PI + F * D * G;
        f = min(f, b == 0 ? 40.0 : 1.0);
        if (f * nl * thr > 0.0004 && march(from, l, uFar, 1.0) < 0.0) L += thr * f * nl * uSunE.x;
      }
    }
    float F = m.f0 + (1.0 - m.f0) * pow(1.0 - nv, 5.0) * (1.0 - m.rough * 0.7);
    float ps = m.metal > 0.5 ? 1.0 : clamp(F * 1.5, 0.1, 0.9);
    float u = rnd();
    if (rnd() < ps) {
      vec3 h = around(n, sqrt((1.0 - u) / (1.0 + (a * a - 1.0) * u)), rnd() * 2.0 * PI);
      rd = reflect(rd, h);
      if (dot(rd, g) <= 0.0) rd = reflect(rd, g);
      thr *= F / ps;
      seen = m.rough < 0.3;
    } else {
      rd = around(n, sqrt(1.0 - u), rnd() * 2.0 * PI);
      if (dot(rd, g) <= 0.0) rd = reflect(rd, g);
      thr *= m.albedo * (1.0 - F) / (1.0 - ps);
      seen = false;
    }
    if (b > 1) { float q = clamp(thr, 0.1, 1.0); if (rnd() > q) break; thr /= q; }
    ro = from;
  }
  return L;
}

void main() {
  uvec2 px = uvec2(gl_FragCoord.xy);
  seed = px.x * 1973u + px.y * 9277u + uint(uPass) * 26699u + 1u;
  rnd(); seed ^= px.y * 7919u; rnd();
  // R2 sequence over the pixel, a tent wide enough to be a lens rather than a grid.
  vec2 j = fract(vec2(0.7548776662, 0.5698402910) * float(uPass) + vec2(hash1(vec2(px)), hash1(vec2(px.yx) + 9.0)));
  j = j * 2.0 - 1.0; j = sign(j) * (1.0 - sqrt(1.0 - abs(j)));
  vec2 s = (gl_FragCoord.xy + j * 0.9) / uSize * 2.0 - 1.0;
  s.y *= uSize.y / uSize.x;
  s = rot(uRoll) * s + uShift;
  vec3 f = normalize(uAim - uCam), r = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u = cross(r, f);
  vec3 rd = f * uLens.x / 18.0 + r * s.x + u * s.y;
  vec3 ro = uCam;
  if (uLens.y > 0.0) {
    vec3 at = ro + rd * uLens.z / (uLens.x / 18.0);
    float A = uLens.x / uLens.y / 2000.0 / uLens.w, q = rnd() * 2.0 * PI, w = sqrt(rnd()) * A;
    ro += (r * cos(q) + u * sin(q)) * w;
    rd = at - ro;
  }
  float L = trace(ro, normalize(rd));
  if (!(L >= 0.0)) L = 0.0;
  L = min(L, 30.0);
  frag = vec4(L, L * L, 0.0, 1.0);
}
