#version 300 es
precision highp float;
uniform sampler2D uSum;
uniform vec2 uSize;
uniform vec4 uTone;   // exposure, contrast, middle grey on paper, black of the paper
uniform vec4 uFilm;   // lens falloff, halation, grain, white of the paper
out vec4 frag;
float at(vec2 p) { return texelFetch(uSum, ivec2(clamp(p, vec2(0.0), uSize - 1.0)), 0).r; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gauss(vec2 p) { return (hash(p) + hash(p + 17.7) + hash(p + 71.3) + hash(p + 113.9)) * 0.5 - 1.0; }
void main() {
  vec2 p = gl_FragCoord.xy;
  float v = at(p);
  float glow = 0.0, sum = 0.0;
  for (int i = 1; i < 90; i++) {
    float k = float(i) / 90.0, a = float(i) * 2.39996;
    float w = exp(-k * 3.0);
    glow += min(4.0, at(p + vec2(cos(a), sin(a)) * k * k * uSize.x * 0.05)) * w; sum += w;
  }
  v = mix(v, glow / sum, uFilm.y);
  vec2 c = (p / uSize - 0.5) * vec2(1.0, uSize.y / uSize.x) * 2.0;
  v *= mix(1.0, 1.0 / pow(1.0 + dot(c, c) * 0.55, 2.0), uFilm.x);
  v = pow(max(v * uTone.x, 0.0) / 0.18, uTone.y) * uTone.z / (1.0 - uTone.z);
  float y = v / (1.0 + v);
  y = mix(uTone.w, uFilm.w, y);
  y = y <= 0.0031308 ? y * 12.92 : 1.055 * pow(y, 1.0 / 2.4) - 0.055;
  float g = 0.0;
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) g += gauss(p + vec2(float(i), float(j))) * (i == 0 && j == 0 ? 0.5 : (i == 0 || j == 0 ? 0.22 : 0.08));
  y += g * uFilm.z * (0.35 + 1.3 * sqrt(max(0.0, y * (1.0 - y))));
  frag = vec4(vec3(y), 1.0);
}
