import { glslKit } from '../../core';

/** Where a grain is at a moment: on its parabola, or lying where it landed. */
const humFlight = `
uniform highp sampler2D sand; uniform float grav, layer;
vec4 humA, humB;
void humTake(int id) {
  ivec2 at = ivec2((id % 256) * 2, id / 256);
  humA = texelFetch(sand, at, 0); humB = texelFetch(sand, at + ivec2(1, 0), 0);
}
/* xyz, and w = 1 while it is in the air */
vec4 humAt(float now) {
  float T = max(humB.y, 1e-5), s = clamp(now - humB.x, 0.0, T), k = s / T;
  float up = step(1e-4, s) * step(1e-4, T - s);
  return vec4(mix(humA.xy, humA.zw, k), (mix(humB.z, humB.w, k) + 0.5) * layer + 0.5 * grav * s * (T - s), up);
}`;

/** Every grain as one point on a map of the plate: red counts what lies there, green the shadows of what flies. */
export const humMapVert = `#version 300 es
precision highp float;
${humFlight}
uniform float now; uniform vec2 half_; uniform vec2 slant; uniform float above; out vec3 kind;
void main() {
  humTake(gl_VertexID);
  vec4 p = humAt(now);
  vec2 q = p.xy - slant * (p.z - 0.5 * layer) * p.w * (1.0 - above);
  gl_Position = vec4(q / half_, 0.0, 1.0);
  gl_PointSize = 1.0;
  kind = vec3((1.0 - p.w) * (1.0 - above), p.w * (1.0 - above), p.w * above * 2.0);
}`;
export const humMapFrag = `#version 300 es
precision highp float; in vec3 kind; out vec4 o;
void main() { o = vec4(kind / 16.0, 0.0); }`;

/**
 * The heap without its grains: how high the sand stands (red, in grains out of twelve) and which way it slopes (green
 * and blue, grains per grain), over a neighbourhood of a few grains. Light has to see the ridge, not every pebble on it.
 */
export const humHeapFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D map; uniform vec2 cell; uniform float dense;
void main() {
  float sum = 0.0, all = 0.0; vec2 lean = vec2(0.0);
  for (int j = -3; j < 4; j++) for (int i = -3; i < 4; i++) {
    vec2 q = vec2(float(i), float(j)) * 2.0; float w = exp(dot(q, q) * -0.055), h = textureLod(map, uv + q * cell, 0.0).r * w;
    sum += h; all += w; lean += h * q;
  }
  float k = 16.0 * dense / all;
  o = vec4(sum * k / 12.0, clamp(0.5 + lean * k * 0.055, 0.0, 1.0), 1.0);
}`;
/** How much light a slope takes from the lamp, 1 where the sand lies level. */
const humSlope = `
float humSlope(vec3 heap, vec3 toLight) {
  vec2 g = heap.yz - 0.5;
  vec3 n = normalize(vec3(g * -11.0 / (1.0 + length(g) * 7.0), 1.0));
  /* light wanders a little way into sand, so the far side of a ridge is dim and not black */
  float d = max(0.0, dot(n, toLight) + 0.1) / (toLight.z + 0.1);
  return d / (0.55 + 0.45 * d);
}`;

/** The lamp stands low, so a ridge a few grains high throws a shadow many grains long. */
export const humLightFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D map, heap; uniform vec2 texel, span; uniform vec3 toLight; uniform float layer, cloud, dense, near_;
/* close by every grain counts; from afar only the heap they make, and that a little steeper than it is */
float high(vec2 p) { return mix(textureLod(heap, p, 0.0).r * 12.0 * 1.35, textureLod(map, p, 0.0).r * 16.0 * dense, near_) * layer; }
void main() {
  vec2 e = texel * 1.1;
  float c = high(uv), l = high(uv - vec2(e.x, 0.0)), r = high(uv + vec2(e.x, 0.0)), d = high(uv - vec2(0.0, e.y)), u = high(uv + vec2(0.0, e.y));
  float h = (c * 2.0 + l + r + d + u) / 6.0;
  vec3 n = normalize(vec3((l - r) / (2.2 * texel.x * span.x), (d - u) / (2.2 * texel.y * span.y), 1.4));
  vec2 way = normalize(toLight.xy); float rise = toLight.z / length(toLight.xy), hide = 0.0;
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 1; i < 11; i++) {
    float s = layer * (0.95 + start * 0.1) * float(i) * (1.0 + 0.08 * float(i));
    hide = max(hide, smoothstep(0.0, layer * 1.1, high(uv + way * s / span) - h - s * rise));
  }
  float round_ = 0.0;
  for (int i = 0; i < 8; i++) { float q = float(i) * 0.7854 + start; round_ += max(0.0, high(uv + vec2(cos(q), sin(q)) * layer * (3.0 + 3.0 * mod(float(i), 2.0)) / span) - h); }
  float over = textureLod(map, uv, 0.0).g * 2.0 + textureLod(map, uv + e, 0.0).g + textureLod(map, uv - e, 0.0).g + textureLod(map, uv + vec2(e.x, -e.y), 0.0).g + textureLod(map, uv + vec2(-e.x, e.y), 0.0).g;
  /* sand in the air is a cloud: the lamp comes in from one side and fades on its way through */
  float mist = 0.0;
  if (cloud > 0.5) for (int i = 0; i < 9; i++) mist += textureLod(map, uv + way * (float(i) + start) * 0.09 / span, 3.0).b * 8.0;
  o = vec4((1.0 - 0.85 * hide) * mix(0.5, clamp(dot(n, toLight) / toLight.z * 0.5, 0.0, 1.0), near_), 1.0 / (1.0 + round_ * 0.5 / layer), exp(-mist * 0.42), exp(-over * 16.0 / 6.0 * 0.8));
}`;

const humLens = `
uniform vec3 eye, camR, camU, camF; uniform vec2 lens;
vec3 humSee(vec3 p) { vec3 d = p - eye; return vec3(dot(d, camR), dot(d, camU), dot(d, camF)); }`;
/** The camera again, as it stands when the shutter closes. */
const humLens2 = `
uniform vec3 eye2, camR2, camU2, camF2;
vec3 humSee2(vec3 p) { vec3 d = p - eye2; return vec3(dot(d, camR2), dot(d, camU2), dot(d, camF2)); }`;

/**
 * A grain on the picture, drawn out along the way it goes while the shutter is open. One point each: fifty
 * thousand of them have to pass sixty times a second.
 */
export const humGrainVert = `#version 300 es
precision highp float;
${humFlight}${humLens}${humLens2}${humSlope}
uniform float now, open, size, focus, iris, near_, ring; uniform vec2 view, half_; uniform vec3 toLight; uniform highp sampler2D lit, heap; uniform vec3 paint; uniform float key; uniform vec2 sunward;
out vec3 frame_; out vec3 shape; out vec3 side; out vec4 look;
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 humHop(float x, float own) {
  float n = mod(floor(x), 512.0), f = fract(x);
  vec2 a = vec2(hash1(n + own * 97.0), hash1(n + own * 53.0 + 7.0)) - 0.5, b = vec2(hash1(n + 1.0 + own * 97.0), hash1(n + 1.0 + own * 53.0 + 7.0)) - 0.5;
  return vec3(mix(a, b, f) * 1.9, 8.0 * f * (1.0 - f)) * size * ring;
}
void main() {
  humTake(gl_VertexID);
  vec4 p = humAt(now - open * 0.5), q = humAt(now + open * 0.5);
  float own = hash1(floor(humA.z * 7919.0) + humA.w * 613.0), other = fract(own * 57.31);
  /* the plate rings on, too faintly for all but the finest grains: they hop where they lie */
  float dance = 0.0;
  if (ring > 0.0 && other < 0.45 && p.w + q.w < 0.5) {
    float beat = 0.075 + 0.09 * own, x0 = (now - open * 0.5) / beat + own * 17.0, x1 = (now + open * 0.5) / beat + own * 17.0;
    vec3 hop = humHop(x0, own); dance = hop.z / size; p.xyz += hop; q.xyz += humHop(x1, own);
  }
  vec3 a = humSee(p.xyz), b = humSee2(q.xyz);
  float deep = 0.5 * (a.z + b.z);
  vec2 A = a.xy / max(a.z, 0.05) * lens * 0.5 * view, B = b.xy / max(b.z, 0.05) * lens * 0.5 * view;
  float unit = lens.y * 0.5 * view.y / max(deep, 0.05);
  float r = size * unit * (0.75 + 0.5 * other), blur = iris * abs(deep - focus) / max(deep, 0.05) * view.y;
  float R = sqrt(r * r + blur * blur);
  vec2 run = 0.5 * (B - A); float h = length(run); vec2 dir = h > 0.01 ? run / h : vec2(1.0, 0.0);
  float ink = min(1.0, 3.1416 * r * r / (3.1416 * R * R + 4.0 * R * h));
  R = max(R, 0.62);
  float soft = max(0.7, blur * 0.35) + 0.8 * min(h, R), box = 2.0 * (h + R + soft) + 1.0;
  vec2 s = 0.5 * (A + B);
  bool gone = deep < 0.1 || ink < 0.004;
  gl_Position = gone ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(s / (0.5 * view), 0.0, 1.0);
  gl_PointSize = gone ? 1.0 : box;
  frame_ = vec3(dir, box); shape = vec3(h, R, soft);
  /* where the lamp is for this grain, and how much of its own shape is big enough to see */
  side = vec3(dot(sunward, dir), dot(sunward, vec2(-dir.y, dir.x)), smoothstep(1.7, 3.6, r) * clamp(1.6 - (blur + h * 0.7) / max(r, 0.1), 0.0, 1.0));
  vec4 around = textureLod(lit, 0.5 + 0.25 * (p.xy + q.xy) / half_, 0.0);
  float up = 0.5 * (p.w + q.w);
  /* in the air: the lamp has to come through whatever hangs between */
  float sun = mix(around.r * mix(1.0, around.a, 0.5), 1.15 * mix(0.06 + 0.94 * around.b, 1.0, clamp(p.z * 0.8 - 0.2, 0.0, 0.5)), up), sky = mix(around.g, 0.9, up);
  sun *= mix(humSlope(textureLod(heap, 0.5 + 0.25 * (p.xy + q.xy) / half_, 0.0).rgb, toLight), 1.0, up);
  float grit = 0.93 + (own - 0.5) * mix(0.66, 0.42, near_);
  float glint = (step(0.985, other) * 1.6 + dance * 0.22) * sun;
  /* even black sand has faces that send the lamp back */
  look = vec4(paint * grit * (key * sun + 0.10 * sky + glint) + (1.0 - paint) * 0.035 * grit * smoothstep(0.35, 0.9, sun), ink);
}`;
export const humGrainFrag = `#version 300 es
precision highp float; in vec3 frame_; in vec3 shape; in vec3 side; in vec4 look; out vec4 o;${glslKit}
void main() {
  vec2 c = (gl_PointCoord - 0.5) * vec2(frame_.z, -frame_.z), spot = vec2(dot(c, frame_.xy), dot(c, vec2(-frame_.y, frame_.x)));
  vec2 p = vec2(sign(spot.x) * max(abs(spot.x) - shape.x, 0.0), spot.y);
  /* broken quartz, not beads */
  float cut = 0.0;
  if (side.z > 0.02) { float q = atan(p.y, p.x + 1e-4); cut = side.z * (0.10 * sin(q * 3.0 + look.r * 91.0) + 0.07 * sin(q * 5.0 + look.r * 173.0)); }
  float d = length(p) - shape.y * (1.0 - side.z * 0.06 + cut), a = clamp(0.5 - d / shape.z, 0.0, 1.0) * look.a;
  if (a < 0.003) discard;
  vec2 n = p / shape.y; float bulge = 1.0 + side.z * (1.15 * dot(n, side.xy) - 0.25 + cut * 1.5);
  o = vec4(toSrgb(look.rgb * max(bulge, 0.12)) * a, a);
}`;

/** The plate and the dark round it. */
export const humPlateFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
${humLens}
uniform vec2 half_, view; uniform float corner_, round_, thick, bare, rush, focus, iris, dense, near_1, cloud; uniform sampler2D lit, heap, map; uniform vec3 steel, coat, ground, toLight, paint; uniform vec4 lampA;
${glslKit}${humSlope}
float sq(float x) { return x * x; }
float rim(vec2 p) {
  if (round_ > 0.5) return length(p) - 1.0;
  vec2 q = abs(p) - half_ + corner_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner_;
}
float fuzz(float x) { float i = floor(x), f = fract(x); return mix(fract(sin(i * 91.7) * 4375.85), fract(sin((i + 1.0) * 91.7) * 4375.85), f * f * (3.0 - 2.0 * f)); }
/* a panel far up, seen in satin: its edges are as wide as the metal is rough */
float panel(vec3 p, vec3 r, vec4 box, float height, float rough) {
  if (r.z < 0.001) return 0.0;
  vec2 q = p.xy + r.xy / r.z * height; float s = rough * (1.0 + length(q - p.xy) * 0.6);
  vec2 e = smoothstep(vec2(-s), vec2(s), box.zw - abs(q - box.xy));
  return e.x * e.y;
}
/* a panel standing behind the plate, for the low views */
float wall(vec3 p, vec3 r) {
  if (r.y < 0.001) return 0.0;
  vec3 q = p + r * (4.5 - p.y) / r.y;
  return smoothstep(-0.1, 1.5, q.z) * (1.0 - smoothstep(1.4, 3.6, q.z)) * (1.0 - smoothstep(0.6, 3.4, abs(q.x + 0.9)));
}
void main() {
  vec3 ray = normalize(camF + camR * (uv.x * 2.0 - 1.0) / lens.x + camU * (uv.y * 2.0 - 1.0) / lens.y);
  float k = -eye.z / min(ray.z, -1e-4); vec3 p = eye + ray * k;
  float d = rim(p.xy), along = dot(p - eye, camF), px = along / (lens.y * 0.5 * view.y);
  float foot = px / max(0.12, -ray.z), soft = max(foot, iris * abs(along - focus) / max(along, 0.1) * view.y * px * 1.6 / max(0.25, -ray.z)) + rush * px;
  float top = ray.z < -1e-3 ? clamp(0.5 - d / soft, 0.0, 1.0) : 0.0;
  vec3 col = ground; float cover = 1.0 - bare;
  /* the side of the plate, under its near rim */
  if (top < 1.0 && ray.z < -1e-3 && d < thick / -ray.z + soft) {
    float hit = -1.0, was = d, step_ = thick / -ray.z / 12.0; vec3 q = p;
    for (int i = 0; i < 12; i++) { vec3 m = q + ray * step_; float e = rim(m.xy); if (hit < 0.0 && e < 0.0) { hit = 1.0; q = q + ray * step_ * clamp(was / (was - e + 1e-6), 0.0, 1.0); was = e; } else if (hit < 0.0) { q = m; was = e; } }
    if (hit > 0.0) {
      vec2 n = normalize(vec2(rim(q.xy + vec2(0.002, 0.0)) - rim(q.xy - vec2(0.002, 0.0)), rim(q.xy + vec2(0.0, 0.002)) - rim(q.xy - vec2(0.0, 0.002))) + 1e-6);
      float down = -q.z / thick;
      vec3 r = reflect(ray, vec3(n, 0.0));
      float shine = 0.05 + 0.5 * smoothstep(0.35, 1.0, r.y * 0.2 - r.x * 0.75) + 0.05 * fuzz(q.z * 900.0);
      col = (steel * shine + coat * (0.10 + 0.25 * max(0.0, dot(n, normalize(toLight.xy))))) * (1.0 - smoothstep(0.35, 1.0, down)) * (0.4 + 0.6 * smoothstep(0.0, 0.12, down));
      float hem = clamp((q.z + thick) / (px * 1.4 + 1e-5), 0.0, 1.0);
      col = mix(ground, col, hem); cover = max(cover, hem);
    }
  }
  /* the stem it stands on */
  if (cover < 1.0 || top < 1.0) {
    vec2 w = ray.xy / length(ray.xy); float across = eye.x * w.y - eye.y * w.x, far = -dot(eye.xy, w), z = eye.z + ray.z * far / length(ray.xy), e = across / 0.085;
    float wide = far / (lens.y * 0.5 * view.y) / 0.085;
    float in_ = clamp(0.5 - (abs(e) - 1.0) / max(wide * 1.5, 0.02), 0.0, 1.0) * step(z, -thick);
    if (in_ > 0.0 && col == ground) { float m = 0.03 + 0.5 * exp(-sq((e + 0.55) / 0.16)) + 0.12 * exp(-sq((e - 0.72) / 0.1)); col = mix(ground, steel * m, in_ * exp((z + thick) * 1.2)); cover = max(cover, in_); }
  }
  if (top > 0.0) {
    vec4 near_ = textureLod(lit, 0.5 + 0.5 * p.xy / half_, 0.0);
    float cosv = -ray.z, fres = 0.32 + 0.68 * pow(1.0 - cosv, 4.0);
    float fine = 1.0 / (1.0 + foot * 260.0), scratch = (fuzz(p.y * 380.0 + fuzz(p.x * 3.0) * 2.0) - 0.5) * fine + (fuzz(p.y * 130.0 + 0.7 * fuzz(p.x * 2.0)) - 0.5) * 0.35;
    vec3 n = normalize(vec3(0.0, scratch * 0.05, 1.0)), r = reflect(ray, n);
    float A = panel(p, r, lampA, 3.2, 0.42), W = wall(p, r);
    /* raking light on a brushed face: a long lobe across the brushing */
    vec3 H = normalize(toLight - ray); float lobe = exp(-sq(H.y / max(H.z, 0.05) / 0.5) - sq(H.x / max(H.z, 0.05) / 0.32));
    vec3 face = steel * fres * (0.006 + 0.62 * A * (0.55 + 0.45 * near_.a) + 0.22 * W * smoothstep(-1.2, 1.4, p.y - 0.4 * p.x) + 0.4 * lobe * near_.a) * (1.0 + 0.5 * scratch);
    face *= mix(1.0, near_.g, 0.75) * mix(1.0, near_.a, 0.35);
    /* a coat of paint takes the light itself, and shows every shadow */
    float fall = 1.12 - 0.16 * dot(p.xy - half_ * vec2(-0.6, 0.6), -normalize(toLight.xy));
    face = face * (1.0 - 0.75 * max(coat.r, max(coat.g, coat.b))) + coat * (1.55 * near_.r * mix(0.4, 1.0, near_.a) * fall + 0.16 * near_.g);
    /* satin steel gives back what stands on it, softly, on the side towards the eye */
    vec2 go = r.xy / max(r.z, 0.22), seat = 0.5 + 0.5 * p.xy / half_; float seen = 0.0, off = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 5; i++) { float s = 0.014 * (float(i) + 0.4 + off); seen += clamp((textureLod(heap, seat + 0.5 * go * s / half_, 0.0).r * 0.22 - s * 0.55) * 60.0, 0.0, 1.0) * 0.24; }
    float hung = cloud > 0.5 ? textureLod(map, seat + 0.5 * go * 0.10 / half_, 4.0).b * 4.0 + textureLod(map, seat + 0.5 * go * 0.22 / half_, 4.0).b * 2.5 : 0.0;
    face += paint * (seen * 0.07 + min(hung, 1.0) * 0.22) * (0.35 + fres);
    /* under the top grains lie others: what shows between them is sand in the shade */
    vec3 mound = textureLod(heap, seat, 0.0).rgb;
    float bed = smoothstep(0.35, 0.95, textureLod(map, seat, 0.0).r * 16.0 * dense) * smoothstep(0.05, 0.11, mound.r);
    face = mix(face, paint * (0.72 * near_.r * humSlope(mound, toLight) + 0.05 * near_.g), bed * (1.0 - 0.55 * near_1));
    /* machined edge: a narrow chamfer that catches the lamp where it faces it */
    float bevel = smoothstep(-0.016 - foot, -0.016 + foot, d);
    vec2 en = normalize(vec2(rim(p.xy + vec2(0.004, 0.0)) - d, rim(p.xy + vec2(0.0, 0.004)) - d) + 1e-6);
    vec3 r2 = reflect(ray, normalize(vec3(en, 1.0)));
    float edge = 0.11 + 0.9 * smoothstep(0.0, 1.0, dot(en, normalize(toLight.xy))) + 0.5 * smoothstep(0.3, 0.95, r2.y);
    face = mix(face, steel * edge + coat * (0.35 + 0.5 * dot(en, normalize(toLight.xy))), bevel);
    col = mix(col, face, top); cover = mix(cover, 1.0, top);
  }
  o = vec4((toSrgb(col) + dither(gl_FragCoord.xy)) * cover, cover);
}`;

/** The bow: a lacquered stick with its hair, as a chain of tapering segments already projected on the picture. */
export const humBowFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec2 view; uniform vec4 stick[9]; uniform vec4 hair[2]; uniform vec4 frog[2]; uniform vec3 paint; uniform float lampSide, round_; uniform vec2 half_, cut;
${humLens}
${glslKit}
float sq(float x) { return x * x; }
/* distance across in units of the radius, signed; softness; along */
vec3 bone(vec2 p, vec4 a, vec4 b, out float side) {
  vec2 ab = b.xy - a.xy; float l = max(dot(ab, ab), 1e-3), k = clamp(dot(p - a.xy, ab) / l, 0.0, 1.0);
  vec2 q = p - a.xy - ab * k; float r = mix(a.z, b.z, k), s = mix(a.w, b.w, k);
  side = (ab.x * q.y - ab.y * q.x) / sqrt(l) / r;
  return vec3(length(q) - r, max(s, 0.8), k);
}
void main() {
  vec2 p = uv * view; vec4 sum = vec4(0.0); float s;
  /* what hangs below the plate is hidden by it */
  vec3 ray = camF + camR * (uv.x * 2.0 - 1.0) / lens.x + camU * (uv.y * 2.0 - 1.0) / lens.y; vec2 on = eye.xy - ray.xy * eye.z / min(ray.z, -1e-3);
  bool over = ray.z < 0.0 && (round_ > 0.5 ? length(on) < 1.0 : max(abs(on.x) - half_.x, abs(on.y) - half_.y) < 0.0);
  vec3 h = bone(p, hair[0], hair[1], s);
  float a = (over && h.z < cut.y ? 0.0 : 1.0) * clamp(0.5 - h.x / h.y, 0.0, 1.0) * min(1.0, 2.0 * mix(hair[0].z, hair[1].z, h.z) / h.y);
  float strand = 0.75 + 0.25 * sin(s * 11.0) * smoothstep(1.5, 4.0, mix(hair[0].z, hair[1].z, h.z));
  sum = vec4(vec3(0.62) * a * strand * (0.55 + 0.45 * s * lampSide), a);
  h = bone(p, frog[0], frog[1], s); a = (over && cut.y > 0.06 ? 0.0 : 1.0) * clamp(0.5 - h.x / h.y, 0.0, 1.0);
  sum = mix(sum, vec4(vec3(0.006 + 0.16 * exp(-sq((s * lampSide - 0.62) / 0.13))), 1.0), a);
  float best = 1e9, side = 0.0, wide = 1.0, where = 0.0;
  for (int i = 0; i < 8; i++) { vec3 c = bone(p, stick[i], stick[i + 1], s); if (c.x < best) { best = c.x; side = s; wide = c.y; where = float(i) + c.z; } }
  a = over && where < cut.x ? 0.0 : clamp(0.5 - best / wide, 0.0, 1.0);
  float n = clamp(side * lampSide, -1.0, 1.0), up = sqrt(max(0.0, 1.0 - n * n));
  /* lacquer: the colour in the round, one thin line of light that thins out along the stick */
  float line = exp(-sq((0.62 * n + 0.785 * up - 0.97) / 0.045)) * (0.25 + 0.75 * smoothstep(0.5, 3.5, where) * (1.0 - smoothstep(5.0, 8.5, where)));
  vec3 lac = paint * (0.05 + 0.95 * pow(max(0.0, 0.62 * n + 0.6 * up), 1.4)) + vec3(0.75) * line + paint * 0.25 * (1.0 - smoothstep(-0.98, -0.75, n));
  sum = mix(sum, vec4(lac, 1.0), a);
  if (sum.a < 0.003) discard;
  o = vec4(toSrgb(sum.rgb / sum.a) * sum.a, sum.a);
}`;

/** The finger: a red felt damper pressed on the plate. */
export const humTipFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec2 view, foot; uniform vec4 ball; uniform float flat_, press; uniform vec3 paint, sunward;
${glslKit}
float sq(float x) { return x * x; }
void main() {
  vec2 p = uv * view, q = (p - ball.xy) / ball.z, f = (p - foot) / ball.z; f.y /= flat_;
  float shade = 0.75 * press * (1.0 - smoothstep(0.5, 1.7, length(f + sunward.xy * 0.45))), d = length(q);
  float a = clamp(0.5 - (d - 1.0) * ball.z / ball.w, 0.0, 1.0) * smoothstep(0.0, 0.4, press);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - d * d)));
  float fuzz = 0.9 + 0.2 * fract(sin(dot(floor(p), vec2(12.99, 78.23))) * 43758.5);
  vec3 c = paint * fuzz * (0.10 + 0.95 * max(0.0, dot(n, normalize(sunward))) + 0.25 * sq(1.0 - n.z));
  float all = a + shade * (1.0 - a);
  if (all < 0.003) discard;
  o = vec4(toSrgb(c) * a, all);
}`;
