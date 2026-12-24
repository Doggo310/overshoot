#version 300 es
precision highp float;
// Takes the dice out of the light, not the texture: pixels are averaged only with places that look the same
// once the known variance of both is allowed for (non-local means after Rousselle et al.).
uniform sampler2D uSum;
uniform vec2 uSize;
uniform float uCalm;
out vec4 frag;
vec4 raw(ivec2 p) { return texelFetch(uSum, clamp(p, ivec2(0), ivec2(uSize) - 1), 0); }
vec2 at(ivec2 p) { vec4 v = raw(p); float n = max(1.0, v.a), m = v.r / n; return vec2(m, max(0.0, v.g / n - m * m) / max(1.0, n - 1.0)); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 mine[9];
  float var = 0.0, hi = 0.0;
  for (int i = 0; i < 9; i++) { mine[i] = at(p + ivec2(i % 3 - 1, i / 3 - 1)); var += mine[i].y / 9.0; if (i != 4) hi = max(hi, mine[i].x); }
  float sum = 0.0, all = 0.0;
  for (int y = -6; y < 7; y++) for (int x = -6; x < 7; x++) {
    ivec2 o = ivec2(x, y);
    float d = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 q = at(p + o + ivec2(i % 3 - 1, i / 3 - 1));
      float vp = max(mine[i].y, var), e = mine[i].x - q.x;
      d += (e * e - (vp + min(vp, q.y))) / (1e-7 + uCalm * uCalm * (vp + q.y));
    }
    float w = exp(-max(0.0, d / 9.0));
    float c = at(p + o).x;
    sum += w * min(c, hi * 1.5 + 0.002); all += w;
  }
  frag = vec4(sum / all, 0.0, 0.0, 1.0);
}
