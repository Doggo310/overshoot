import { glslKit } from '../../core';

/**
 * One ray of light per pixel, straight up from the table through everything that lies on it. The light is a Stokes
 * vector, the sheets are matrices; that the crossing is black and the word is not comes out of the product.
 */
export const polarFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform vec2 halfs;
uniform float px, zoom, radius, thick, expose_, midZ, pane, half_;
uniform vec3 eye;            // where the lens stands over the table; z is one over its height
uniform vec4 low, mid_, top_;   // a sheet: centre, and how far it moves while the shutter is open
uniform vec4 lowT, midT, topT;  // its turn, where its tape sits, the angle the tape sweeps, how long the tape is
uniform mat4 lowM, midM, topM, letterM;
uniform sampler2D field;
uniform vec4 box;
uniform vec4 pin;            // home of the lower sheet, and the cosine and sine of its turn
uniform float hasWord, bright; // bright: above 1 while the word is lighter than what surrounds it
uniform vec3 lamp, tape;
${glslKit}
const vec2 WINDOW = vec2(-0.60, 0.80);   // where in the room the window is, seen from the table

vec2 lift(vec2 p, float z) { return p + (eye.xy - p) * z * eye.z; }

/* A tall window of six panes, mirrored in a sheet that is not quite flat. Sky above, roofs below. */
float glass(vec2 p, vec2 n) {
  vec2 q = p * 1.6 - eye.xy * 0.6 + n;
  q = mat2(0.946, -0.325, 0.325, 0.946) * (q - vec2(1.30, 2.05));
  q.x += q.y * 0.10;
  float s = 0.075;
  vec2 a = abs(q) - vec2(0.78, 1.36);
  float open = (1.0 - smoothstep(-s, s, a.x)) * (1.0 - smoothstep(-s, s, a.y));
  float bars = smoothstep(-0.02, 0.016 + s, min(abs(q.x), abs(abs(q.y) - 0.46)));
  return open * bars * (0.80 + 0.42 * q.y);
}

/* Slope of the sheet: a slow buckle that belongs to it and turns with it. */
vec2 buckle(vec2 d, float turn, float seed) {
  float c = cos(turn), s = sin(turn);
  vec2 q = vec2(c * d.x + s * d.y, c * d.y - s * d.x);
  vec2 n = vec2(cos(q.x * 2.3 + seed + q.y * 1.1), cos(q.y * 2.9 + seed * 1.7 - q.x * 0.8)) * 0.16
         + vec2(cos(q.x * 5.1 - q.y * 3.0 + seed * 2.3), cos(q.y * 4.7 + q.x * 2.2 + seed)) * 0.03;
  n += q * 0.12;
  return vec2(c * n.x - s * n.y, c * n.y + s * n.x);
}

/* How much of the window a sheet takes away from the table under it. */
float shade(vec2 p, vec4 at, float z) {
  vec2 d = p + WINDOW * z * 0.95 - at.xy;
  float r = length(d);
  float w = z * 0.8 + px + abs(dot(at.zw, d / max(r, 1e-4)));
  return 1.0 - (1.0 - half_) * smoothstep(0.5, -0.5, (r - radius) / w);
}

void sheet(inout vec4 S, inout vec3 C, vec2 g, vec4 at, vec4 turn, mat4 M, float z, float seed) {
  vec2 p = lift(g, z);
  vec2 d = p - at.xy;
  float r = length(d);
  vec2 n = d / max(r, 1e-4);
  float sd = r - radius;
  float run = abs(dot(at.zw, n)), w = px * 1.5 + run;
  if (sd > w + 0.05) return;
  // Exposure comes after coverage and would eat into every edge; a still edge gives way in advance.
  float keen = mix(0.5, 1.0, clamp(run / (px * 4.0), 0.0, 1.0));
  float cov = pow(clamp(0.5 - sd / w, 0.0, 1.0), keen);
  /* the cut edge: a narrow slope that throws the light sideways, wider where the lens sees its wall */
  float b = thick * (0.45 + 1.6 * max(0.0, dot(n, (eye.xy - p) * eye.z)));
  float in1 = pow(clamp(0.5 - (sd + b * 0.38) / w, 0.0, 1.0), keen), in2 = clamp(0.5 - (sd + b) / w, 0.0, 1.0);
  float rim = cov - in1, lip = in1 - in2;
  vec4 T = M * S;
  C *= mix(1.0, half_, cov);
  S = mix(S, T, cov);
  float facing = dot(n, WINDOW);
  S *= 1.0 - 0.70 * rim - 0.12 * lip;
  S.x += 0.012 * rim + lip * (0.05 + 0.40 * pane * pow(max(facing, 0.0), 6.0));
  // The buckle moves the window by less than half a unit: far from it there is nothing to work out.
  vec2 far = abs(p * 1.6 - eye.xy * 0.6 - vec2(1.30, 2.05));
  float win = far.x < 1.95 && far.y < 2.35 ? glass(p, buckle(d, turn.x, seed)) : 0.0;
  S.x += cov * 0.045 * pane * (0.30 * win + 0.002);
  /* the tape along the rim */
  if (sd < -0.052 - w) return;
  float phi = atan(d.y, d.x + 1e-6) - turn.y;
  phi -= 6.2831853 * floor(phi / 6.2831853 + 0.5);
  float B = max(turn.z, px / radius);
  float along = clamp((min(phi + B * 0.5, turn.w) - max(phi - B * 0.5, -turn.w)) / B, 0.0, 1.0);
  float wide = 0.052, past = 0.012;
  float across = clamp(0.5 - (sd - past) / w, 0.0, 1.0) - clamp(0.5 - (sd + wide) / w, 0.0, 1.0);
  float t = along * across;
  /* folded over the rim: it rounds off outside, shows its thickness inside, and it is glossy */
  float fold = smoothstep(past - 0.016, past, sd), step_ = smoothstep(px * 2.5, 0.0, sd + wide);
  float sheen = 0.95 + 0.10 * facing + 0.08 * smoothstep(0.05, 0.6, S.x) - 0.30 * fold - 0.30 * step_;
  float gloss = 0.10 * smoothstep(0.012, 0.0, abs(sd - past + 0.016)) * max(facing + 0.35, 0.0) + 0.05 * glass(p, d * 0.3);
  C = mix(C, tape * sheen + gloss * pane, t);
  S *= 1.0 - t;
}

float fieldAt(vec2 l) {
  vec2 q = (l - box.xy) / box.zw;
  float d = textureLod(field, vec2(q.x, -q.y) * 0.5 + 0.5, 0.0).r;
  vec2 out_ = max(abs(q) - 1.0, 0.0) * box.zw;
  return d + length(out_);
}

void letters(inout vec4 S, vec2 g, float z) {
  vec2 p = lift(g, z);
  vec2 d = p - low.xy;
  vec2 l = vec2(pin.z * d.x + pin.w * d.y, pin.z * d.y - pin.w * d.x) + pin.xy;
  if (any(greaterThan(abs(l - box.xy), box.zw + 0.03))) return;
  float sd = fieldAt(l);
  float w = px * 1.5 + length(low.zw) * 0.7;
  if (sd > w + 0.02) return;
  float cov = pow(clamp(0.5 - sd / w, 0.0, 1.0), bright);
  S = mix(S, letterM * S, cov);
  float b = max(thick * 0.26, px * 1.2);
  float rim = cov - pow(clamp(0.5 - (sd + b) / w, 0.0, 1.0), bright);
  if (rim > 0.0) {
    float e = 0.004;
    vec2 n = vec2(fieldAt(l + vec2(e, 0.0)) - fieldAt(l - vec2(e, 0.0)), fieldAt(l + vec2(0.0, e)) - fieldAt(l - vec2(0.0, e)));
    n = normalize(vec2(pin.z * n.x - pin.w * n.y, pin.z * n.y + pin.w * n.x) + 1e-6);
    S *= 1.0 - rim * (0.22 - 0.16 * dot(n, WINDOW));
    S.x += rim * 0.10 * pane * pow(max(dot(n, WINDOW), 0.0), 3.0);
  }
}

void main() {
  vec2 g = (uv * 2.0 - 1.0) * halfs * zoom;
  /* opal glass, lit from below, and a little daylight from the window */
  float fall = dot(g, g) / dot(halfs, halfs);
  float table = 0.84 - 0.10 * fall + 0.012 * sin(g.x * 1.3 + 0.7) * sin(g.y * 1.1);
  float day = shade(g, low, thick * 0.6) * shade(g, mid_, midZ * 0.85) * shade(g, top_, thick * 3.4);
  vec4 S = vec4(table + 0.26 * day * (1.0 + 0.12 * dot(g, WINDOW)), 0.0, 0.0, 0.0);
  vec3 C = vec3(0.0);
  sheet(S, C, g, low, lowT, lowM, thick, 0.4);
  if (hasWord > 0.5) letters(S, g, thick * 1.5);
  sheet(S, C, g, mid_, midT, midM, midZ, 2.1);
  sheet(S, C, g, top_, topT, topM, thick * 4.0, 2.1);
  vec3 x = (S.x + 0.0005) * lamp * expose_ + C;
  o = vec4(toSrgb(1.0 - exp(-x)) + dither(gl_FragCoord.xy), 1.0);
}`;
