import { glslKit } from '../../core';

/* Everything is worked out on the plate: x to the right, y up the plate, z off it; one unit is the radius of a ball. */

/** What a ball takes from the plate under it: some of the sky, and some of the lamp. The map is multiplied together. */
export const tiltShadeVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;     // place, and how far below the top of the plate the ground lies here
layout(location = 2) in vec4 go;       // the way it goes while the shutter is open
uniform vec4 field;                    // middle and half size of the map
uniform vec3 toLight;
out vec2 p;
out vec4 made;                         // where the shadow falls, height, softness
out vec2 run;
void main() {
  float h = max(ball.z + ball.w, 0.4);
  vec2 off = -toLight.xy / toLight.z * h;
  float soft = min(0.34 + 0.30 * h, 4.5), reach = ball.z + ball.w > 4.0 ? 0.0 : 4.2;
  float r = max(1.0 + soft * 1.3, reach * 0.5 + length(off) * 0.5 + 1.0) + length(go.xy) * 0.5;
  run = go.xy;
  vec2 mid = reach > 0.0 ? off * 0.5 : off;
  p = mid + corner * r;
  made = vec4(off, h, soft);
  gl_Position = vec4((ball.xy + p - field.xy) / field.zw, 0.0, ball.z + ball.w < -0.5 ? -1.0 : 1.0);
}`;
export const tiltShadeFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 p;
in vec4 made;
in vec2 run;
out vec4 o;
/** Distance from a ball that is drawn out along its way. */
float drawn(vec2 q, float r2) { q -= run * clamp(dot(q, run) / max(r2, 1e-5), -0.5, 0.5); return dot(q, q); }
void main() {
  float r2 = dot(run, run), thin = 1.7 / (1.7 + sqrt(r2));
  float h = made.z, l2 = drawn(p, r2) + h * h;
  float sky = min(h / (l2 * sqrt(l2)), 0.93) * smoothstep(17.6, 9.0, l2) * thin;
  float d = sqrt(drawn(p - made.xy, r2)), w = made.w;
  float lamp = smoothstep(1.0 + w, 1.0 - w, d) / (1.0 + 0.9 * max(w - 0.6, 0.0) * max(w - 0.6, 0.0)) * smoothstep(1.0 + w * 1.3, 1.0 + w * 0.7, d);
  o = vec4(1.0 - sky, 1.0 - 0.9 * lamp * thin, 1.0, 1.0);
}`;

const tiltStudio = `
uniform mat3 toWorld;                  // the lamps hang still while the plate tilts
uniform vec4 keyBox, strip, front;     // middle and half size of each lamp, seen from the plate on a ceiling one unit up
uniform vec3 power;
uniform float reachUp;                 // how far a step along the plate moves the lamps
float side(float x, float h, float w) { return clamp((x + h) / w + 0.5, 0.0, 1.0) - clamp((x - h) / w + 0.5, 0.0, 1.0); }
float pane(vec2 p, vec4 r, float w) { p -= r.xy; return side(p.x, r.z, w) * side(p.y, r.w, w); }
/** The dark room above, with its lamps. */
float ceiling(vec3 P, vec3 R, float blur) {
  vec3 D = toWorld * R;
  float up = max(D.z, 0.015);
  vec2 at = D.xy / up - P.xy * reachUp;
  float w = blur / (up * up) + 0.02, on = smoothstep(0.0, 0.08, D.z);
  /* a white wall on the side of the lamp, black cloth on the other: polished steel lives on the line between them */
  float turn = dot(D.xy, normalize(keyBox.xy)), c = 0.015 + mix(0.02, 0.76 - 0.34 * D.z, smoothstep(-0.03 - blur, 0.07 + blur, turn)) * smoothstep(0.0, 0.22, D.z);
  float key = pane(at, keyBox, w);
  c = mix(c, power.x * (0.72 + 0.28 * smoothstep(-1.0, 1.0, (at.y - keyBox.y) / keyBox.w)), key * on);
  c = mix(c, power.y, pane(at, strip, w) * on);
  c = mix(c, power.z, pane(at, front, w * 1.6) * on);
  return c;
}
`;

export const tiltPlateFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D relief, shade;
uniform vec3 eye, camR, camU, camF, toLight, ground, floorColor;
uniform vec2 lens;
uniform vec4 field, map;               // extent of the shade map and of the relief: middle, half size
uniform vec4 slab;                     // right edge, near edge, thickness, how far the floor lies below
uniform float deepest, px, bare, flat_;
uniform vec4 rouge;                    // the red ball
uniform vec2 seat;                     // where it belongs: drilled deeper than the rest
uniform vec3 paint;
out vec4 o;
${glslKit}
float depthAt(vec2 p) { return textureLod(relief, (p - map.xy) / (map.zw * 2.0) * vec2(1.0, -1.0) + 0.5, 0.0).x; }
float inside_(float a, float d) { return 1.0 - 0.45 * a * smoothstep(0.0, 0.8, d); }
vec2 lossAt(vec2 p) {
  vec2 k = (p - field.xy) / field.zw;
  return mix(textureLod(shade, k * 0.5 + 0.5, 0.0).xy, vec2(1.0), smoothstep(0.97, 1.0, max(-k.x, k.y)));
}
void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = normalize(camF + camR * (s.x / lens.x) + camU * (s.y / lens.y));
  vec2 lean = D.xy / -D.z, p = eye.xy + lean * eye.z;
  float edge = min(slab.x - p.x, p.y - slab.y), on = clamp(edge / (px * 1.1) + 0.5, 0.0, 1.0);
  vec3 col = vec3(0.0);
  float alpha = 1.0;
  if (on < 1.0) {
    /* past the edge: the near side of the plate, and the floor a hand's breadth below it */
    vec2 f = p + lean * slab.w;
    vec2 q = f + toLight.xy / toLight.z * slab.w * 0.8;
    float under = smoothstep(-15.0, 13.0, min(slab.x - q.x, q.y - slab.y)), close_ = smoothstep(-22.0, 6.0, min(slab.x - f.x, f.y - slab.y));
    vec3 low = floorColor * (1.0 - 0.30 * under) * (1.0 - 0.34 * close_);
    alpha = 1.0;
    if (bare > 0.5) { alpha = 1.0 - (1.0 - 0.30 * under) * (1.0 - 0.34 * close_); low = vec3(0.0); }
    float t = (slab.y - eye.y) / (abs(D.y) < 1e-3 ? 1e-3 : D.y), z = eye.z + D.z * t, x = eye.x + D.x * t;
    float face = clamp((z + slab.z) / px + 0.5, 0.0, 1.0) * clamp((slab.x - x) / px + 0.5, 0.0, 1.0) * step(z, 0.2);
    vec3 cut = ground * (0.40 + 0.20 * smoothstep(-slab.z, 0.0, z));
    col = mix(low, cut, face);
    alpha = mix(alpha, 1.0, face);
  }
  if (on > 0.0) {
    float d0 = depthAt(p), d = d0, z = 0.0, wall = 0.0;
    vec3 N = vec3(0.0, 0.0, 1.0);
    vec2 q = p, g = vec2(0.0);
    float inside = clamp(d0 / (px * 1.3) + 0.5, 0.0, 1.0), fillet = min(deepest, 0.95), e = 0.12 + px * 0.5;
    if (d0 > -0.6) g = vec2(depthAt(p + vec2(e, 0.0)) - depthAt(p - vec2(e, 0.0)), depthAt(p + vec2(0.0, e)) - depthAt(p - vec2(0.0, e))) / (2.0 * e);
    /* the broken edge around the pocket */
    float edge_ = smoothstep(0.17 + px, 0.0, abs(d0 + 0.06)) * min(1.0, 0.24 / px) * dot(g, toLight.xy) * 0.30;
    if (inside > 0.0) {
      /* down into it: the walls are a quarter round, as the cutter leaves them */
      for (int i = 0; i < 4; i++) {
        float k = clamp(1.0 - max(d, 0.0) / fillet, 0.0, 1.0);
        z = mix(z, -(deepest - fillet) * smoothstep(0.0, 0.12, d) - fillet * sqrt(max(1.0 - k * k, 0.0)), i == 0 ? 1.0 : 0.7);
        q = p - lean * z;
        d = depthAt(q);
      }
      g = vec2(depthAt(q + vec2(e, 0.0)) - depthAt(q - vec2(e, 0.0)), depthAt(q + vec2(0.0, e)) - depthAt(q - vec2(0.0, e))) / (2.0 * e);
      float k = clamp(1.0 - max(d, 0.0) / fillet, 0.0, 0.94);
      wall = k / sqrt(1.0 - k * k);
      /* the way of the cutter, row beside row */
      float turn = sin(d * 6.2832 / 1.1) * 0.10 * smoothstep(0.3, 1.0, d) * clamp(0.5 / max(px, 0.05) - 1.0, 0.0, 1.0);
      N = normalize(vec3(g * (wall + turn), 1.0));
    }
    vec2 loss = lossAt(q);
    float even = 0.62 * loss.y + 0.38 * loss.x, lit = even;
    if (inside > 0.0) {
      /* the lip of the pocket throws a shadow of its own */
      float h = -z, nl = max(dot(N, toLight), 0.0) / toLight.z;
      float lip = smoothstep(-0.45, 0.35, depthAt(q + toLight.xy / toLight.z * h * 0.85) - 0.02);
      lip = mix(1.0, lip, smoothstep(0.02, 0.3, h));
      float room = 1.0 - 0.42 * (1.0 - smoothstep(0.0, 2.6, d)) * smoothstep(0.0, 0.6, h) - 0.06 * smoothstep(0.0, 0.6, h);
      lit = mix(even, 0.62 * nl * lip * loss.y + 0.38 * (0.5 + 0.5 * N.z) * room * loss.x, inside);
    }
    if (inside > 0.0) {
      float r = length(q - seat), rim_ = r - 0.98;
      lit = mix(lit * (1.0 + 0.5 * smoothstep(0.16 + px, 0.0, abs(rim_ - 0.05)) * dot(normalize(q - seat + 1e-4), toLight.xy)), 0.035 + 0.05 * smoothstep(0.2, 1.0, r), inside * clamp(0.5 - rim_ / (px * 1.2), 0.0, 1.0));
    }
    lit = lit * (1.0 + edge_) * mix(1.0, loss.x, mix(0.35, 0.95, inside));                  // hardly any light gets down between them
    /* light falls off away from the lamp */
    lit *= flat_ * (1.0 - 0.10 * smoothstep(0.1, 1.5, length((p - field.zw * vec2(-0.45, 0.55)) / field.zw * vec2(0.8, 0.7))));
    float rim = min(slab.x - p.x, p.y - slab.y);
    lit *= 1.0 + 0.06 * smoothstep(0.5 + px, 0.5 - px, rim) * step(slab.x - p.x, p.y - slab.y) - 0.16 * smoothstep(0.5 + px, 0.5 - px, rim) * step(p.y - slab.y, slab.x - p.x);
    vec3 c = ground * lit;
    /* a dark plate is seen by its sheen */
    float pale = max(ground.r, max(ground.g, ground.b)), sheen = pow(max(dot(N, normalize(toLight - D)), 0.0), 40.0);
    c += (0.028 * sheen * loss.y + 0.35 * max(edge_, 0.0)) * smoothstep(0.35, 0.02, pale) * inside_(inside, d0);
    /* the red one colours what lies next to it */
    vec3 r = vec3(q, z) - rouge.xyz;
    float near_ = rouge.w / (1.0 + dot(r, r) * 0.9);
    c *= mix(vec3(1.0), 0.35 + 0.65 * paint / max(paint.r, 0.01), 0.8 * near_);
    float a = 1.0;
    if (bare > 0.5) { a = clamp(1.0 - lit, 0.0, 1.0); c = vec3(0.0); }
    col = mix(col, c, on);
    alpha = mix(alpha, a, on);
  }
  o = vec4((toSrgb(col / max(alpha, 1e-3)) + dither(gl_FragCoord.xy)) * alpha, alpha);
}`;

/** A ball, as a disc that faces the camera, long enough for the way it goes while the shutter is open. */
export const tiltBallVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;     // place; radius of the red one, 0 for the others
layout(location = 2) in vec4 go;       // the way it goes while the shutter is open
layout(location = 3) in vec4 turned;
layout(location = 4) in vec4 n0;
layout(location = 5) in vec4 n1;
layout(location = 6) in vec4 n2;
layout(location = 7) in vec4 n3;
layout(location = 8) in vec4 n4;
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
uniform float px;
out vec4 spot;                         // place on the disc; how far it moves across the picture
out vec4 at;
out vec4 body;
out vec4 a0; out vec4 a1; out vec4 a2; out vec4 a3; out vec4 a4;
void main() {
  vec3 W = normalize(eye - ball.xyz), X = normalize(cross(camU, W)), Y = cross(W, X);
  float size = max(ball.w, 1.0);
  vec2 m = vec2(dot(go.xyz, X), dot(go.xyz, Y)) / size;
  float l = length(m), pad = 1.0 + px * 1.5;
  vec2 u = l > 1e-4 ? m / l : vec2(1.0, 0.0), v = vec2(-u.y, u.x);
  vec2 e = u * corner.x * (pad + l * 0.5) + v * corner.y * pad;
  spot = vec4(e, m);
  at = ball; body = turned;
  a0 = n0; a1 = n1; a2 = n2; a3 = n3; a4 = n4;
  vec3 A = ball.xyz + (X * e.x + Y * e.y) * size - eye;
  float w = dot(A, camF);
  gl_Position = vec4(dot(A, camR) * lens.x, dot(A, camU) * lens.y, 0.0, w);
}`;
export const tiltBallFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec4 spot, at, body, a0, a1, a2, a3, a4;
uniform sampler2D shade;
uniform vec3 eye, camU, toLight, ground, paint, metal;
uniform vec4 field, slab, rouge;
uniform float px, polish, flat_, many;
out vec4 o;
${glslKit}
${tiltStudio}
vec3 plateSeen(vec3 P, vec3 R, float blur) {
  /* the white plate below, as far as it goes */
  float t = (P.z + 0.2) / max(-R.z, 0.02);
  vec2 q = P.xy + R.xy * min(t, 60.0);
  vec2 loss = textureLod(shade, (q - field.xy) / (field.zw * 2.0) + 0.5, 0.0).xy;
  float in_ = smoothstep(-0.6, 0.6, min(slab.x - q.x, q.y - slab.y)) * smoothstep(55.0, 8.0, t);
  return ground * flat_ * mix(0.05, 0.97 * loss.x * (0.45 + 0.55 * loss.y), in_);
}
/** What a neighbour shows, one bounce further on. */
vec3 again(vec3 P, vec3 R, float blur, float red) {
  float h = smoothstep(-0.12, 0.10, R.z);
  float c = ceiling(P, R, blur + 0.05) * h + (1.0 - h) * 0.30 * smoothstep(0.0, -0.9, R.z);
  return red > 0.5 ? paint * (0.35 + 0.75 * max(dot(normalize(P), toLight), 0.0)) + 0.05 * c : metal * c * 0.92;
}
void near_(vec3 n, vec3 N, vec3 R, float blur, inout float cover, inout float t, inout vec3 who) {
  vec3 a = n - N;
  float b = dot(a, R), m = dot(a, a) - b * b;
  if (b <= 0.0 || m >= 1.0) return;
  float s = b - sqrt(1.0 - m);
  if (s < t) { t = s; who = n; cover = 1.0 - smoothstep(1.0 - 2.6 * blur - 0.02, 1.0, m); }
}
vec3 look(vec2 e, vec3 W, vec3 X, vec3 Y, float rush) {
  float z = sqrt(max(1.0 - dot(e, e), 0.0));
  /* the room is seen from a little lower than the balls are, so that the plate takes the lower half */
  vec3 N = X * e.x + Y * e.y + W * z, V = W * 0.906 - Y * 0.423, R = 2.0 * dot(N, V) * N - V, P = at.xyz + N;
  float blur = min((1.8 * px + rush) / max(z, 0.22), 0.8);
  /* marks turn with the ball: a fine band where the halves were ground together, and handling */
  vec4 q = body;
  vec3 B = N + 2.0 * cross(-q.xyz, cross(-q.xyz, N) + q.w * N);
  float seam = smoothstep(0.045 + px + rush, 0.02, abs(B.z)) * min(1.0, 0.05 / (px + rush)), worn = 0.5 + 0.5 * sin(B.x * 7.0 + 2.0 * sin(B.y * 5.0)) * sin(B.z * 6.0 + B.y * 3.0);
  float rough = (1.0 - polish) * 0.75 + 0.03 * worn;
  blur += rough;
  float down = smoothstep(blur * 0.5 + 0.03, -blur * 0.5 - 0.03, R.z + 0.03);
  vec3 seen = mix(vec3(ceiling(P, R, blur)), plateSeen(P, vec3(R.xy, min(R.z, -0.02)), blur), down);
  float cover = 0.0, t = 1e3;
  vec3 who = vec3(0.0);
  near_(a0.xyz, N, R, blur, cover, t, who);
  near_(vec3(a0.w, a1.xy), N, R, blur, cover, t, who);
  near_(vec3(a1.zw, a2.x), N, R, blur, cover, t, who);
  near_(a2.yzw, N, R, blur, cover, t, who);
  near_(a3.xyz, N, R, blur, cover, t, who);
  near_(vec3(a3.w, a4.xy), N, R, blur, cover, t, who);
  if (cover > 0.0) {
    vec3 M = normalize(N + R * t - who), Q = reflect(R, M);
    vec3 far = at.xyz + who - rouge.xyz;
    seen = mix(seen, again(vec3(at.xyz + who + M) * vec3(1.0), Q, blur * 2.0, rouge.w * step(dot(far, far), 0.3)), cover);
  }
  float f = 1.0 - z, f5 = f * f * f * f * f;
  if (at.w > 0.5) {
    float nl = max(dot(N, toLight), 0.0), under = 0.5 + 0.5 * N.z;
    vec3 c = paint * (0.98 * nl + 0.24 * under) * (1.0 - 0.18 * seam);
    return c + mix(vec3(0.13), vec3(1.0), f5 * 0.5) * max(seen - 0.25, vec3(0.0));       // lacquer: only the lamps show in it
  }
  /* a dark ring where it curves away parts it from the next one */
  vec3 c = mix(metal, vec3(1.0), f5 * 0.6) * seen * (1.0 - 0.10 * worn * worn) * (1.0 - 0.72 * smoothstep(0.84 - px, 1.0, length(e)));
  return mix(c, c * 0.62 + 0.10, seam * 0.7);
}
void main() {
  vec3 W = normalize(eye - at.xyz), X = normalize(cross(camU, W)), Y = cross(W, X);
  vec2 e = spot.xy, m = spot.zw;
  float a = dot(m, m), b = dot(e, m), l = dot(e, e), cover = 0.0, t0 = 0.0, t1 = 0.0;
  if (a < px * px * 0.5) cover = clamp((1.0 - sqrt(l)) / px + 0.5, 0.0, 1.0);
  else {
    /* for how much of the open shutter does the disc cover this pixel? */
    for (int i = 0; i < 3; i++) {
      float r = 1.0 + (float(i) - 1.0) * px * 0.5, h = b * b - a * (l - r * r);
      if (h <= 0.0) continue;
      h = sqrt(h);
      float s0 = max((b - h) / a, -0.5), s1 = min((b + h) / a, 0.5);
      if (s1 > s0) { cover += (s1 - s0) / 3.0; t0 = s0; t1 = s1; }
    }
  }
  if (cover <= 0.002) discard;
  if (at.z < 0.9 && at.x > slab.x) {
    /* gone over the far edge: the plate hides it */
    vec3 A = at.xyz + X * e.x + Y * e.y;
    float x0 = A.x + (eye.x - A.x) * -A.z / (eye.z - A.z);
    if (A.z < 0.0) cover *= clamp((x0 - slab.x) / px + 0.5, 0.0, 1.0);
  }
  vec3 c = vec3(0.0);
  float n = a < 0.01 ? 1.0 : clamp(ceil(sqrt(a) * 1.7) + 1.0, 2.0, many);
  for (int i = 0; i < 7; i++) {
    if (float(i) >= n) break;
    vec2 q = e - m * mix(t0, t1, (float(i) + 0.5) / n);
    float r = length(q);
    if (r > 0.985) q *= 0.985 / r;
    c += min(look(q, W, X, Y, n > 1.0 ? sqrt(a) * (t1 - t0) / n * 0.85 : 0.0), vec3(n > 1.0 ? 2.6 : 1.0));   // a lamp drawn out stays brighter than white for a while
  }
  o = vec4((toSrgb(c / n) + dither(gl_FragCoord.xy)) * cover, cover);
}`;
