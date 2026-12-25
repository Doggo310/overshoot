import { glslKit } from '../../core';

/**
 * Paper, grating, second sheet. The paper is fetched pixel for pixel. How much of a pixel lies open under the bars, averaged
 * over the time the shutter is open, is an exact integral, so bars of any width slide without a flicker. The second sheet
 * carries a picture of its own, followed in short steps while it flies.
 */
export const barrierFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform sampler2D print_, whole_;
uniform vec4 axis;             // unit vector along which the sheets slide, where it starts, half the stage across it
uniform vec4 one, two;         // leading edge in px when the shutter opens, how far it runs, slant over half the stage, how far the slant runs
uniform vec4 rule;             // pitch, slit under the grating: start behind the edge and width, how far the second sheet laps over it
uniform vec4 size;             // length of a sheet, width of the grip, home of the second sheet, steps
uniform vec3 paper, ink, grip;
${glslKit}
/* Second integral of a train of slits, without the parts that cancel out below. */
float train(float x, float d) {
  float f = fract(x);
  float p = f < d ? 0.5 * f * f * (1.0 - d) : 0.5 * d * d * (1.0 - d) + d * (f - d) - 0.5 * d * (f * f - d * d);
  float all_ = 0.5 * d * (1.0 - d);
  return p - all_ * f;
}
/* Share of this pixel and this moment that sees through the slits of a sheet whose edge runs from e to e + run. */
float slits(float x, float e, float run, float start, float wide) {
  float w = 1.0 / rule.x, d = wide * w, r = run * w, a = (x - 0.5 - e - start) * w, seen = 0.0;
  if (abs(r) < 0.004) {
    a -= 0.5 * r;
    seen = (floor(a + w) * d + min(fract(a + w), d) - floor(a) * d - min(fract(a), d)) / w;
  } else {
    seen = d + (train(a + w, d) - train(a + w - r, d) - train(a, d) + train(a - r, d)) / (w * r);
  }
  return clamp(seen, 0.0, 1.0);
}
/* Share of the exposure in which this pixel lies beyond an edge that runs from e to e + run. */
float past(float x, float e, float run) {
  float r = max(abs(run), 1.0);
  return clamp((x - (e + 0.5 * run)) / r + 0.5, 0.0, 1.0);
}
void main() {
  vec2 p = gl_FragCoord.xy;
  float x = dot(p, axis.xy) + axis.z;
  float lean = dot(p, vec2(axis.y, axis.x)) / axis.w - 1.0;
  float white = texelFetch(print_, ivec2(p), 0).r;
  vec2 cell = 1.0 / vec2(textureSize(whole_, 0));
  float e1 = one.x + one.z * lean, r1 = one.y + one.w * lean;
  float e2 = two.x + two.z * lean, r2 = two.y + two.w * lean;
  // Light in x, red in y. The grating over the paper, and its grip.
  float under = past(x, e1 - size.x, r1) - past(x, e1, r1);
  vec2 c = vec2(white * (1.0 - under + under * slits(x, e1, r1, rule.y, rule.z)), 0.0);
  c = mix(c, vec2(0.0, 1.0), past(x, e1, r1) - past(x, e1 + size.y, r1));
  float over = past(x, e2 - size.x, r2) - past(x, e2, r2);
  if (over > 0.0) {
    // What the second sheet carries past this pixel. No two neighbours look at the same moments, so no copies can be counted.
    float stir = 0.5 + 128.0 * dither(p), own = 0.0, all_ = 0.0;
    for (int i = 0; i < 16; i++) {
      float k = float(i);
      if (k >= size.w) { break; }
      float b = e2 + r2 * (size.w < 1.5 ? 0.5 : (k + stir) / size.w);
      float here = clamp(b - x + 0.5, 0.004, 1.0);
      own += here * textureLod(whole_, (p - axis.xy * (b - size.z)) * cell, 0.0).r;
      all_ += here;
    }
    c = mix(c, vec2(own / all_, 0.0), over * (1.0 - slits(x, e2, r2, rule.y + rule.w, rule.z - 2.0 * rule.w)));
  }
  c = mix(c, vec2(0.0, 1.0), past(x, e2, r2) - past(x, e2 + size.y, r2));
  o = vec4(toSrgb(ink + c.x * (paper - ink) + c.y * (grip - ink)), 1.0);
}`;
