import { glslKit } from '../../core';

/**
 * Print, sheet, second sheet. The print is fetched pixel for pixel; how much of a pixel lies open under the bars,
 * averaged over the time the shutter is open, is an exact integral, so bars of any width slide without a flicker.
 */
export const barrierFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform sampler2D print_;
uniform float flip;           // 1 when the ground is the light part of the print
uniform vec4 one, two;         // pitch in px, offset in pitches at shutter opening, how far it runs until it closes, open share
uniform vec4 oneAt, twoAt;     // trailing and leading edge when the shutter opens, how far they run, width of the grip
uniform vec3 paper, ink, grip;
${glslKit}
/* Second integral of a train of slits, without the parts that cancel out below. */
float train(float x, float d) {
  float f = fract(x);
  float p = f < d ? 0.5 * f * f * (1.0 - d) : 0.5 * d * d * (1.0 - d) + d * (f - d) - 0.5 * d * (f * f - d * d);
  float all_ = 0.5 * d * (1.0 - d);
  return p - all_ * f;
}
float slits(float x, vec4 s) {
  float a = (x - 0.5) / s.x - s.y, w = 1.0 / s.x;
  float run = abs(s.z) < 0.004 ? 0.004 : s.z;
  a -= abs(s.z) < 0.004 ? 0.5 * (s.z - run) : 0.0;
  return clamp(s.w + (train(a + w, s.w) - train(a + w - run, s.w) - train(a, s.w) + train(a - run, s.w)) / (w * run), 0.0, 1.0);
}
/* Share of the exposure in which this pixel lies right of an edge that runs from e to e + run. */
float past(float x, float e, float run) {
  float r = max(abs(run), 1.0);
  return clamp((x - (e + 0.5 * run)) / r + 0.5, 0.0, 1.0);
}
void main() {
  float x = gl_FragCoord.x;
  float white = texelFetch(print_, ivec2(int(x), int(gl_FragCoord.y)), 0).r;
  white = mix(white, 1.0 - white, flip);
  float under1 = past(x, oneAt.x, oneAt.z) - past(x, oneAt.y, oneAt.z);
  float under2 = past(x, twoAt.x, twoAt.z) - past(x, twoAt.y, twoAt.z);
  float light = (1.0 - under1 + under1 * slits(x, one)) * (1.0 - under2 + under2 * slits(x, two));
  vec3 c = mix(ink, paper, white * light);
  float g1 = past(x, oneAt.y, oneAt.z) - past(x, oneAt.y + oneAt.w, oneAt.z);
  float g2 = past(x, twoAt.x - twoAt.w, twoAt.z) - past(x, twoAt.x, twoAt.z);
  c = mix(c, grip, g1);
  c = mix(c, grip, g2);
  o = vec4(toSrgb(c), 1.0);
}`;
