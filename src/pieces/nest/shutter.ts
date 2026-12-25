/** Copies one pass may take. */
export const NEST_TAPS = 24;

/**
 * The mean of one picture seen through several views, in light, not in paint: squares are close enough to light and
 * leave a flat colour exactly as it was.
 */
export const nestFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D src;
uniform vec2 size;           // of the picture, px
uniform vec2 half_;          // of what is drawn
uniform float up, count;     // up: -1 when drawing to the stage, which counts its rows from below
uniform vec4 taps[${NEST_TAPS}];  // turn and scale, shift
uniform float heft[${NEST_TAPS}]; // how far the shutter is open
void main() {
  vec2 p = (gl_FragCoord.xy - half_) * vec2(1.0, up);
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int i = 0; i < ${NEST_TAPS}; i++) {
    if (float(i) >= count) break;
    vec4 m = taps[i];
    vec3 c = textureLod(src, (vec2(m.x * p.x - m.y * p.y, m.x * p.y + m.y * p.x) + m.zw) / size + 0.5, 0.0).rgb;
    sum += c * c * heft[i];
    all += heft[i];
  }
  o = vec4(sqrt(sum / all), 1.0);
}`;
