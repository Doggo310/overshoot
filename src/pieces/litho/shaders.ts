import { glslKit } from '../../core';

const lithoHead = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** Steps of every search and every sum below. */
export const LITHO_LOOKS = 16;

/**
 * Thickness from tone. Light that crosses a slab of thickness T is weakened by exp(-mu T), so the slab that
 * lets through exactly the tone L is ln(1/L) / mu thick. Dark is thick, thick stands out: a negative landscape.
 */
export const lithoThickFrag = `${lithoHead}
in vec2 uv; uniform sampler2D picture; uniform vec2 crop, texel; uniform float floorTone, lod, gain; out vec4 o;
void main() {
  vec2 p = 0.5 + (uv - 0.5) * crop;
  p.y = 1.0 - p.y;
  float sum = 0.0;
  // A cutter has a width: a small bell takes the pixel steps off.
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 c = textureLod(picture, p + vec2(float(i), float(j)) * texel, lod).rgb;
    float w = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0);
    sum += w * log(floorTone + (1.0 - floorTone) * clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)) * gain, 0.0, 1.0));
  }
  float t = clamp(sum / 16.0 / log(floorTone), 0.0, 1.0);
  o = vec4(t, exp(t * log(floorTone)), t, 1.0);
}`;

export const lithoBlurFrag = `${lithoHead}
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 s = vec4(0.0);
  float n = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) / 3.4;
    float w = exp(-0.5 * x * x);
    s += w * textureLod(src, uv + dir * float(i), 0.0);
    n += w;
  }
  o = s / n;
}`;

/** Sanding: takes the noise of the photograph off the clay and leaves its edges. Runs across, then up. */
export const lithoSandFrag = `${lithoHead}
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 c = textureLod(src, uv, 0.0), s = c;
  float n = 1.0;
  for (int i = 1; i <= 5; i++) for (int k = -1; k <= 1; k += 2) {
    vec4 q = textureLod(src, uv + dir * float(i * k), 0.0);
    float a = (q.r - c.r) * 13.0;
    float w = exp(-0.07 * float(i * i) - a * a);
    s += q * w;
    n += w;
  }
  o = s / n;
}`;

/** How high the lamp has to stand before it reaches a point: the steepest slope to anything between the two. */
export const lithoHorizonFrag = `${lithoHead}
in vec2 uv; uniform sampler2D thick; uniform vec2 toward, size; uniform float relief, texels; out vec4 o;
void main() {
  float here = textureLod(thick, uv, 0.0).r, best = 0.0, d = 0.012;
  for (int i = 0; i < 30; i++) {
    vec2 q = uv + toward * d / size * 0.5;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
    best = max(best, (textureLod(thick, q, log2(max(1.0, d * 0.13 * texels))).r - here - 0.03) * relief / d); // the tooth of the clay casts no shadow worth drawing
    d = d * 1.13 + 0.002;
  }
  o = vec4(best, best, best, 1.0);
}`;

/** Slopes of the front, with the tooth of unglazed clay added, and the horizon next to them. */
export const lithoSlopeFrag = `${lithoHead}
in vec2 uv; uniform sampler2D thick, horizon; uniform vec2 size, texel; uniform float relief, grain; out vec4 o;
float lithoHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lithoNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lithoHash(i), lithoHash(i + vec2(1.0, 0.0)), f.x), mix(lithoHash(i + vec2(0.0, 1.0)), lithoHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float clay(vec2 p) { return lithoNoise(p * 210.0) * 0.34 + lithoNoise(p * 97.0 + 7.0) * 0.4 + lithoNoise(p * 23.0 + 3.0) * 0.9 + lithoNoise(p * 6.0) * 3.0; }
void main() {
  float l = textureLod(thick, uv - vec2(texel.x, 0.0), 0.0).r, r = textureLod(thick, uv + vec2(texel.x, 0.0), 0.0).r;
  float b = textureLod(thick, uv - vec2(0.0, texel.y), 0.0).r, t = textureLod(thick, uv + vec2(0.0, texel.y), 0.0).r;
  vec2 slope = vec2(r - l, t - b) * relief / (4.0 * texel * size);
  vec2 p = uv * size;
  float e = 0.003;
  slope += vec2(clay(p + vec2(e, 0.0)) - clay(p - vec2(e, 0.0)), clay(p + vec2(0.0, e)) - clay(p - vec2(0.0, e))) * grain * 0.0009 / (2.0 * e);
  // Steeper than this no cutter goes, and it keeps eight-bit targets usable.
  slope *= 1.0 / sqrt(1.0 + dot(slope, slope) / 4.0);
  o = vec4(0.5 + slope * 0.25, clamp(textureLod(horizon, uv, 0.0).r * 0.8, 0.0, 1.0), lithoNoise(p * 60.0 + 11.0));
}`;

/** Distance to the nearest crack, drawn as a band around every piece of it; the closest one wins. */
export const lithoCrackVert = `#version 300 es
layout(location = 0) in vec2 at; layout(location = 1) in vec4 ends; uniform vec2 size; out vec2 p; out vec4 line;
void main() { p = at; line = ends; gl_Position = vec4(at / size, 0.0, 1.0); }`;
export const lithoCrackFrag = `${lithoHead}
in vec2 p; in vec4 line; out vec4 o;
void main() {
  vec2 a = p - line.xy, b = line.zw - line.xy;
  float d = length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-8), 0.0, 1.0));
  o = vec4(min(1.0, d * 16.0), 0.0, 0.0, 1.0);
}`;

/** The room: plate, table, wall and lamp, in linear light, one pass. World units: the plate stands in z = 0, its back at 0. */
export const lithoRoomFrag = `${lithoHead}
in vec2 uv; out vec4 o;
uniform sampler2D relief, slope, cracks, shards;
uniform vec3 eye, right, up, ahead;
uniform vec2 lens;          // half the picture at distance one
uniform vec4 plate;         // half size, corner radius (or, for a disc, its radius), 1 = disc
uniform vec4 body;          // thinnest, relief height, absorption, share of scattered light
uniform vec4 broken;        // half the width of a crack, tilt of the pieces, 1 = there are cracks, px per picture height
uniform vec4 lampA, lampB;  // place and tilt when the shutter opens and closes
uniform vec4 flame;         // colour of the filament times its power, size of the lamp
uniform vec4 key;           // direction it shines from in the plane, slope it stands at, power
uniform vec4 cord;
uniform float texels, pixel, bodies;
${glslKit}
float lithoGrain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float sdPlate(vec2 p) {
  if (plate.w > 0.5) return length(p) - plate.z;
  vec2 q = abs(p) - plate.xy + plate.z;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - plate.z;
}
/** Outline, cracks and the missing piece. Negative is clay. */
float sdClay(vec2 p) {
  float d = sdPlate(p);
  if (broken.z < 0.5) return d;
  vec2 q = p / plate.xy * 0.5 + 0.5;
  float c = textureLod(cracks, q, 0.0).r / 16.0;
  float hole = step(0.5, textureLod(shards, vec2(q.x, 1.0 - q.y), 0.0).b);
  // Some pieces fit, some have lost their edge.
  float fit = 0.5 + 0.5 * sin(p.x * 7.0 + 2.6 * sin(p.y * 9.0)) * sin(p.y * 6.0 + 1.3);
  return max(d, broken.x * (0.25 + 1.5 * fit * fit) + mix(-c, c, hole));
}
/** The key light stands on one side, so it falls off across the plate. */
float closeness(vec2 p) { float d = 1.0 - 0.42 * dot(key.xy, p) / max(plate.x, plate.y); return 1.0 / (d * d); }
/** What reaches the back of the plate, 1 straight behind the lamp. The iris follows the lamp, so only the shape changes. */
float reach(vec2 p, vec3 l) { float k = l.z * l.z / (l.z * l.z + dot(p - l.xy, p - l.xy)); return k * sqrt(k); }
float reached(vec2 p) { return (reach(p, lampA.xyz) + reach(p, mix(lampA.xyz, lampB.xyz, 0.5)) + reach(p, lampB.xyz)) / 3.0; }

/** The lamp on its cord, around its filament. Returns what covers the room (premultiplied) and adds what shines. */
vec4 lampBody(vec2 l, float px, inout vec3 shine) {
  float aa = px;
  vec4 c = vec4(0.0);
  // Cord.
  float cd = 0.5 - (abs(l.x) - 0.1) / aa;
  cd = clamp(cd, 0.0, 1.0) * min(1.0, 0.2 / aa + 0.35) * step(2.9, l.y);
  float cn = clamp(l.x / 0.1, -1.0, 1.0);
  float lit = max(0.0, 0.35 - 0.75 * cn) * key.w * 0.9;
  vec3 red = cord.rgb;
  c = mix(c, vec4(red * (lit + 0.015) + red * flame.rgb * 1.6 / (1.0 + l.y * l.y * 0.1), 1.0), cd); // the lamp lights its own cord
  // Socket: a turned cylinder in the same red, a dark ring where the glass goes in.
  vec2 s = abs(l - vec2(0.0, 2.15)) - vec2(0.62, 0.95) + 0.16;
  float sd = length(max(s, 0.0)) + min(max(s.x, s.y), 0.0) - 0.16;
  float n = clamp(l.x / 0.62, -1.0, 1.0);
  float soft = smoothstep(-0.86, -0.7, n) * (1.0 - smoothstep(-0.36, -0.12, n));
  vec3 sock = red * (key.w * (0.2 + 0.55 * max(0.0, 0.2 - n)) + 0.012) + vec3(0.5) * soft * key.w * 0.75;
  sock += red * flame.rgb * (0.1 + 0.25 * smoothstep(2.6, 1.1, l.y)) * (1.0 - 0.6 * n * n);
  sock *= mix(0.12, 1.0, smoothstep(1.32, 1.4, l.y)) * mix(1.0, 0.45, smoothstep(0.8, 1.0, abs(n)));
  // Glass: a tube with a round end. You see it by what it bends away, not by itself.
  vec2 g = l - vec2(0.0, clamp(l.y, -0.72, 1.4));
  float gd = length(g) - 0.86;
  float inside = clamp(0.5 - gd / aa, 0.0, 1.0);
  float nx = g.x / 0.86, rim = clamp(length(g) / 0.86, 0.0, 1.0);
  float edge = pow(rim, 7.0);
  vec3 glass = vec3(0.5) * key.w * (smoothstep(-0.78, -0.66, nx) * (1.0 - smoothstep(-0.52, -0.38, nx)) * smoothstep(1.3, 1.0, l.y) * smoothstep(-1.1, -0.7, l.y) * 0.55 + edge * 0.16);
  glass += flame.rgb * (0.05 * edge + 0.05 * exp(-49.0 * (nx - 0.55) * (nx - 0.55)) * smoothstep(1.2, 0.3, abs(l.y)));
  c.rgb = mix(c.rgb, c.rgb * 0.86 + glass, inside);
  c.a = mix(c.a, max(c.a, 0.18 + 0.7 * edge), inside);
  // Two wires hold the coil.
  float ax = abs(l.x) - 0.44 - 0.03 * l.y;
  float wire = clamp(0.5 - (abs(ax) - 0.028) / aa, 0.0, 1.0) * min(1.0, 0.056 / aa) * step(0.0, l.y) * step(l.y, 1.4);
  c = mix(c, vec4(vec3(0.05) * key.w + flame.rgb * 0.12, 1.0), wire * 0.8);
  float sc = clamp(0.5 - sd / aa, 0.0, 1.0);
  c = mix(c, vec4(sock, 1.0), sc);
  // The coil itself: a helix seen from the side.
  float k = 38.0, amp = 0.115;
  float wave = l.y - amp * sin(l.x * k);
  float steep = amp * k * cos(l.x * k);
  float dist = abs(wave) / sqrt(1.0 + steep * steep);
  float thin = mix(clamp(0.5 - (dist - 0.022) / aa, 0.0, 1.0), smoothstep(amp + aa, amp - aa * 0.5, abs(l.y)) * 0.55, smoothstep(0.05, 0.12, aa));
  shine += flame.rgb * 9.0 * thin * smoothstep(0.47 + aa, 0.47, abs(l.x)) * (1.0 - sc);
  return c;
}

vec3 roll(vec3 c) { return mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c)); }

void main() {
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 ray = normalize(ahead + right * ndc.x * lens.x + up * ndc.y * lens.y);
  float grain = lithoGrain(gl_FragCoord.xy);
  vec3 lamp = mix(lampA.xyz, lampB.xyz, 0.5);          // z counts away from the viewer
  vec3 lampAt = vec3(lamp.xy, -lamp.z);
  float lum = lamp.z * lamp.z;                         // power that gives 1 on the plate at this distance

  /* ---- the plate ---- */
  float tall = body.x + body.y;
  float s0 = (tall - eye.z) / ray.z, s1 = -eye.z / ray.z;
  vec2 front = eye.xy + ray.xy * s0, back = eye.xy + ray.xy * s1;
  float px = pixel * s0;
  float d0 = sdPlate(front), d1 = sdPlate(back);
  vec3 col = vec3(0.0);
  float solid = 0.0;
  if (min(d0, d1) < px * 2.0) {
    float lod = max(0.0, log2(px * texels));
    // Where the ray meets the relief.
    float s = (body.x + body.y * 0.6 - eye.z) / ray.z;
    for (int i = 0; i < 2; i++) {
      vec2 q = eye.xy + ray.xy * s;
      s = (body.x + body.y * textureLod(relief, q / plate.xy * 0.5 + 0.5, lod).r - eye.z) / ray.z;
    }
    vec2 p = eye.xy + ray.xy * s;
    float dp = sdClay(p), db = sdClay(back);
    float face = clamp(0.5 - dp / px, 0.0, 1.0);
    solid = clamp(0.5 - min(dp, db) / px, 0.0, 1.0);
    vec2 q = p / plate.xy * 0.5 + 0.5;
    vec4 a = textureLod(relief, q, lod);
    vec4 b = textureLod(slope, q, lod);
    vec2 g = (b.rg - 0.5) * 4.0;
    if (broken.z > 0.5) {
      vec4 id = textureLod(shards, vec2(q.x, 1.0 - q.y), 0.0);
      g += (id.rg - 0.5) * broken.y;
    }
    vec3 n = normalize(vec3(-g, 1.0));

    /* Light from behind: Beer-Lambert along the way it really takes, plus what has been scattered sideways. */
    float e = reached(p);
    vec2 aside = p - lamp.xy;
    float sine = dot(aside, aside) / (dot(aside, aside) + lamp.z * lamp.z);
    float longer = 1.0 / sqrt(1.0 - sine / 2.4);         // bent towards the normal on the way in
    float straight = exp(-body.z * a.r);
    float through = mix(straight, a.g, body.w * (0.55 + 0.45 * a.r));
    through += a.a * 0.16 * body.w;                       // and what has wandered a long way
    vec3 tone = pow(vec3(max(through, 1e-4)), vec3(1.26, 1.3, 1.355) * mix(1.0, longer, 0.6));
    // Slopes that face away from the lamp let more of it out.
    vec2 away = aside / sqrt(dot(aside, aside) + lamp.z * lamp.z);
    float lean = 1.0 + clamp(dot(n.xy, away), -0.6, 0.6) * 0.7;
    // Some light comes straight on: a hot core on the line between eye and filament, washed out when the lamp is far.
    vec2 line = mix(eye.xy, lamp.xy, eye.z / (eye.z + lamp.z));
    vec2 c = (p - line) / (0.05 + lamp.z * 0.24);
    float core = 0.85 * exp(-dot(c, c)) / (1.0 + lamp.z * lamp.z * 2.0);
    vec3 glow = flame.rgb * tone * e * lean * (1.0 + core);

    /* Light from the front: a long soft box, low over the clay. */
    float high = key.z;
    vec3 lit = vec3(0.0);
    if (key.w > 0.0) {
      float close = closeness(p);
      vec3 kd = normalize(vec3(key.xy, high));
      float edge = 0.02 + high * 0.24;
      float seen = smoothstep(-edge, edge, high - b.b * 1.25);
      float lambert = max(0.0, dot(n, kd));
      // Clay is a little translucent: light creeps past the terminator.
      lambert = mix(lambert, max(0.0, (dot(n, kd) + 0.4) / 1.4), 0.24);
      float hollow = clamp(0.55 + (a.r - a.b) * 1.5, 0.1, 1.2);
      lit = vec3(0.86) * key.w * close * (lambert * mix(0.06, 1.0, seen) * 1.7 + (0.02 + 0.42 * high) * hollow);
      lit *= 0.955 + 0.09 * b.a;
    }
    col = lit + glow;

    /* The cut edge: short ways out, so it glows; seen from the side, so it catches the lamp. */
    float edgeE = reached(back) + 0.25 * lum / (lum + dot(back - lamp.xy, back - lamp.xy)) ;
    vec3 wall = flame.rgb * vec3(1.0, 0.92, 0.8) * edgeE * 1.1 + vec3(0.8) * key.w * high * (0.35 + 1.2 * max(0.0, key.x));
    // Near the rim light also leaves through the side.
    col *= 1.0 - 0.25 * smoothstep(-0.012, 0.0, dp);
    col += flame.rgb * 0.1 * edgeE * exp(dp * 90.0);
    col = mix(wall, col, face);
  }

  if (solid < 1.0) {
    /* ---- behind everything: wall and table ---- */
    float floorY = -(plate.w > 0.5 ? plate.z : plate.y) - 0.004;
    float far = (-3.4 - eye.z) / ray.z;
    float down = ray.y < -1e-4 ? (floorY - eye.y) / ray.y : 1e5;
    vec3 room;
    if (down < far) {
      vec3 p = eye + ray * down;
      vec3 l = lampAt - p;
      float r2 = dot(l, l);
      // In front of the plate the lamp only gets past it, not through.
      float cut = p.z / (p.z + lamp.z);
      vec2 through = mix(p.xy, lamp.xy, clamp(cut, 0.0, 1.0));
      float free = p.z > 0.0 ? smoothstep(-0.03, 0.09, sdPlate(through)) : 1.0;
      room = flame.rgb * lum * max(l.y, 0.0) / (r2 * sqrt(r2)) * free * 0.012;
      // Polished stone: the lamp and the plate stand on their heads in it, and blur with their height.
      vec3 m = vec3(ray.x, -ray.y, ray.z);
      float fres = 0.05 + 0.6 * pow(1.0 - m.y, 5.0);
      vec3 a = p - lampAt;
      float near = max(0.0, -dot(a, m));
      float miss = length(a + m * near);
      float wide = 0.035 + 0.05 * near;
      room += flame.rgb * 0.05 * fres * lum / (0.05 + lum) * wide / (wide * wide + miss * miss) * free * smoothstep(0.0, 0.1, near);
      if (p.z > 0.0) {
        float s = p.z / max(-m.z, 1e-3);
        vec2 q = p.xy + m.xy * s;
        float blur = 0.01 + s * 0.12;
        float on = clamp(0.5 - sdPlate(q) / blur, 0.0, 1.0);
        vec4 t = textureLod(relief, q / plate.xy * 0.5 + 0.5, log2(1.0 + blur * texels * 0.5));
        // The clay throws its light every way, so little of it is left this far down.
        vec3 front = flame.rgb * 1.5 * t.g * reached(q) + vec3(key.w * key.z * closeness(q) * (1.5 - 0.9 * t.r));
        room += front * on * fres * 0.9 * exp(-1.1 * s);
      }
      // The key light grazes the stone too.
      room += vec3(0.0045) * key.w * key.z * 4.0 * exp(-0.5 * dot(p.xz, p.xz));
    } else {
      vec3 p = eye + ray * far;
      vec3 l = lampAt - p;
      float r2 = dot(l, l);
      room = flame.rgb * lum * max(l.z, 0.0) / (r2 * sqrt(r2)) * 0.0085;
      room += vec3(0.0055) * key.w * key.z * 4.0 * exp(-0.22 * dot(p.xy - vec2(0.8, 0.4), p.xy - vec2(0.8, 0.4)));
    }

    /* ---- the lamp ---- */
    {
      float s = (-lamp.z - eye.z) / ray.z;
      vec2 at = eye.xy + ray.xy * s;
      float px = pixel * s / flame.w;
      vec2 mid = at - lamp.xy;
      float reachOf = flame.w * 4.0 + length(lampA.xy - lampB.xy);
      if (abs(mid.x) < reachOf + abs(mid.y) * 0.6 && mid.y > -reachOf) {
        vec4 sum = vec4(0.0);
        vec3 shine = vec3(0.0);
        float n = 0.0;
        for (int i = 0; i < ${LITHO_LOOKS}; i++) {
          if (float(i) >= bodies) break;
          vec4 l = mix(lampA, lampB, (float(i) + grain) / bodies);
          vec2 q = (at - l.xy) / flame.w;
          float c = cos(l.w), k = sin(l.w);
          q = vec2(c * q.x - k * q.y, k * q.x + c * q.y);
          sum += lampBody(q, px, shine);
          n += 1.0;
        }
        sum /= n;
        room = room * (1.0 - sum.a) + sum.rgb + shine / n;
      }
    }
    col = mix(room, col, solid);
  }

  /* Glare of the naked filament in the lens, only while the plate does not hide it. */
  vec2 cross2 = mix(eye.xy, lamp.xy, eye.z / (eye.z + lamp.z));
  float bare = smoothstep(-0.02, 0.05, sdClay(cross2));
  vec3 toLamp = normalize(lampAt - eye);
  float ang = length(ray - toLamp) * length(lampAt - eye) / flame.w;
  col += flame.rgb * bare * (0.10 / (0.35 + ang * ang) + 0.012 / (1.0 + ang));

  o = vec4(toSrgb(roll(max(col, 0.0))) + dither(gl_FragCoord.xy), 1.0);
}`;

/** One texture for the room: thickness, scattered light, thickness and light of the neighbourhood. */
export const lithoMergeFrag = `${lithoHead}
in vec2 uv; uniform sampler2D thick, near, wide; out vec4 o;
void main() { vec4 w = textureLod(wide, uv, 0.0); o = vec4(textureLod(thick, uv, 0.0).r, textureLod(near, uv, 0.0).g, w.r, w.g); }`;
