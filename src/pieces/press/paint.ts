
/** Most letters one mesh carries. */
export const PRESS_MAX = 32;

/* Shared by every pass that draws the letters: smooth skinning by position and deformation gradient. */
const skin = `
uniform highp sampler2D nodes;
uniform float lag, thick, plump;
layout(location = 0) in vec4 rest;     // x, y, edge, dome (heights squared; edge < 0 = far end of the side wall)
layout(location = 1) in vec2 pixel;
layout(location = 2) in vec4 n0;
layout(location = 3) in vec4 n1;
layout(location = 4) in vec4 w0;
layout(location = 5) in vec4 w1;
vec2 drift = vec2(0.0);    // speed of this vertex
vec4 cellAt(int i) { return texelFetch(nodes, ivec2(i & 511, i >> 9), 0); }
void bend(float n, float w, inout vec2 p, inout vec4 f) {
  if (w <= 0.0) return;
  int i = int(n) * 2;
  vec4 a = cellAt(i), b = cellAt(i + 1);
  p += w * (a.xy + a.zw * lag);
  drift += w * a.zw;
  f += w * b;
}
/* World position of this vertex. f = deformation gradient (row major); swell = how far the front face is pushed out: x scales it, y domes it. */
vec3 foam(out vec4 f, out vec2 swell) {
  vec2 p = vec2(0.0); f = vec4(0.0);
  for (int k = 0; k < 4; k++) bend(n0[k], w0[k], p, f);
  for (int k = 0; k < 4; k++) bend(n1[k], w1[k], p, f);
  p += vec2(dot(f.xy, rest.xy), dot(f.zw, rest.xy));
  float area = clamp(f.x * f.w - f.y * f.z, 0.35, 1.8), all = dot(f, f);
  // What is squeezed out of the plane comes towards the camera.
  float least = sqrt(max(0.5 * (all - sqrt(max(all * all - 4.0 * area * area, 0.0))), 0.0));
  float load = clamp(1.0 - least, 0.0, 0.7);
  swell = vec2(1.0 + 0.5 * load, plump * (0.05 + 1.6 * load * load + 0.5 * max(0.0, 1.0 - area)));
  float z = rest.z < 0.0 ? -thick : swell.x * sqrt(rest.z + swell.y * rest.w);
  return vec3(p, z);
}`;

/** Straight-on map of the letters: height, and one. Blurred, it answers "what is near this point?" */
export const pressFrontVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;        // x0, y0, width, height
out vec4 v;
void main() {
  vec4 f; vec2 s;
  vec3 p = foam(f, s);
  v = vec4(max(p.z, 0.0), drift, 1.0);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
export const pressFrontFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = v; }`;

export const pressBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0.0); float s = 0.0;
  for (int i = -4; i <= 4; i++) { float x = float(i) / 1.9, w = exp(-0.5 * x * x); c += w * texture(src, uv + dir * float(i)); s += w; }
  o = c / s;
}`;

export const pressCopyFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform float weight;
void main() { o = texture(src, uv) * weight; }`;

/** Motion blur while playing: one drawing, smeared along the speed found at each place. A paused frame gets the real thing. */
export const pressSmearFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, near2;
uniform vec4 frame;
uniform vec3 eye, camR, camU, camF, lens;
uniform float open, taps;
void main() {
  // Where this pixel meets the plane the letters stand in.
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 ray = camF + camR * q.x + camU * q.y;
  float far = -eye.z / ray.z;
  vec2 at = eye.xy + ray.xy * far;
  vec4 d = texture(near2, (at - frame.xy) / frame.zw);
  vec2 go = d.a > 0.004 ? d.yz / d.a * open / far : vec2(0.0);
  go = 0.5 * lens.xy * vec2(dot(vec3(go, 0.0), camR), dot(vec3(go, 0.0), camU));
  if (dot(go, go) < 1e-6) { o = texture(src, uv); return; }
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(0.0);
  for (float i = 0.5; i < taps; i++) o += texture(src, uv + go * ((i + a * 0.7) / taps - 0.5));
  o /= taps;
}`;

/** Surfaces, baked into a tile that repeats every one em: slope of the foam (xy), its pores (z), the tooth of paint and stone (w). */
export const pressNoiseFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, float cells) {
  p *= cells;
  vec2 i = floor(p), f = fract(p), j = mod(i + 1.0, cells); i = mod(i, cells); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i + cells), h21(vec2(j.x, i.y) + cells), f.x), mix(h21(vec2(i.x, j.y) + cells), h21(j + cells), f.x), f.y);
}
/* Bubbles that were cut open: one per cell, most of them tiny. */
float pores(vec2 p, float cells, float some) {
  p *= cells;
  vec2 c = floor(p), f = fract(p);
  float deep = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), i = mod(c + g, cells);
    vec2 at = g + 0.2 + 0.6 * vec2(h21(i + 3.1), h21(i + 7.7)) - f;
    float r = 0.10 + 0.34 * pow(h21(i + 1.3), 3.0);
    deep = max(deep, h21(i + 9.2) < some ? 1.0 - smoothstep(r * 0.55, r, length(at)) : 0.0);
  }
  return deep;
}
float cut(vec2 p) { return max(pores(p, 118.0, 0.55), 0.7 * pores(p + 0.37, 211.0, 0.6)); }
void main() {
  vec2 e = vec2(0.0012, 0.0);
  float c = cut(uv);
  vec2 slope = vec2(cut(uv + e.xy), cut(uv + e.yx)) - c;
  vec2 dent = vec2(n(uv + e * 8.0, 18.0), n(uv + e.yx * 8.0, 18.0)) - n(uv, 18.0);
  float tooth = 0.5 * n(uv, 260.0) + 0.3 * n(uv, 131.0) + 0.2 * n(uv, 37.0);
  o = vec4(0.5 - slope * 0.28 - dent * 0.3, c, tooth);
}`;

/* Everything that letters, slot and slab need to know about the machine and its light. */
const light = `
uniform sampler2D near1, near2, near3, noise;
uniform vec4 frame, steel;  // steel: half width of the slot, front plane, underside of the slab, its slope
uniform vec3 toLight, eye;
uniform float span;         // how far the lamp has to reach
uniform vec3 ground, slab, white;
uniform float shade, back;
vec2 onMap(vec2 p) { return (p - frame.xy) / frame.zw; }
vec3 shoulder(vec3 c) { return mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)), step(0.8, c)); }
/* The lamp hangs close: the far corner of the machine gets half of what the near one gets. */
float near(vec3 p) { vec2 d = (p.xy - vec2(toLight.x * 1.4, 0.75) * span) / span; return 0.52 + 0.62 * exp(-dot(d, d) * 0.62); }
float under(float x) { return steel.z + steel.w * x; }
/* How much of the big lamp reaches a place inside the slot, past the edges of the slab and the walls. */
float opening(vec3 p) {
  float s = max(steel.y - p.z, 0.0) / toLight.z;
  vec2 at = p.xy + toLight.xy * s;
  float w = 0.02 + 0.42 * s;
  float a = smoothstep(-w, w, under(at.x) - at.y) * smoothstep(-w, w, at.x + steel.x) * smoothstep(-w, w, steel.x - at.x);
  return mix(1.0, a, shade);
}
/* Red paint lights what is close to it: the share of the view a place has of the underside. */
float reddened(vec3 p, vec3 n) {
  float h = max(under(p.x) - p.y, 0.0);
  return (0.46 + 0.54 * n.y) * (0.85 * exp(-h / 0.075) + 0.14 * exp(-h / 0.40));
}
`;

const view = `
uniform vec3 camR, camU, camF;
uniform vec3 lens;         // focal / aspect, focal, size of a pixel at the front plane
vec4 project(vec3 p) {
  vec3 q = p - eye;
  float w = dot(q, camF);
  return vec4(vec2(dot(q, camR) * lens.x, dot(q, camU) * lens.y), (w - 1.0) / 60.0 * 2.0 * w - w, w);
}`;

/** The slot: one block of stone-grey metal with a channel cut into it, seen straight on. */
export const pressSlotFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform float solid;
void main() {
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 rd = camF + camR * q.x + camU * q.y;
  vec3 a = eye + rd * ((steel.y - eye.z) / rd.z);      // where the ray meets the front plane
  float tooth = texture(noise, a.xy * 0.5).w - 0.5;
  vec3 face = ground * (near(a) * 0.98 + tooth * 0.05);

  // Hairline of light along the edges of the cut, where the tool left a tiny chamfer.
  float px = lens.z;
  vec2 e = vec2(steel.x - abs(a.x), a.y);
  float within = min(e.x, e.y);
  float mouth = clamp(within / px + 0.5, 0.0, 1.0);
  face *= 1.0 + 0.22 * smoothstep(0.012, 0.004, -within) * (e.y < e.x ? 1.0 : a.x > 0.0 ? 1.0 : -0.9);

  // Into the channel: floor, walls, the slab's underside or the back, whichever comes first.
  vec3 r = rd / -rd.z;
  float depth = steel.y + back;
  float tf = r.y < 0.0 ? a.y / -r.y : 1e3;
  float tx = r.x > 0.0 ? (steel.x - a.x) / r.x : r.x < 0.0 ? (steel.x + a.x) / -r.x : 1e3;
  float rise = r.y - steel.w * r.x;
  float ts = rise > 0.0 ? (under(a.x) - a.y) / rise : 1e3;
  float t = max(min(min(tf, tx), min(ts, depth)), 0.0);
  vec3 p = a + r * t, n = vec3(0.0, 0.0, 1.0), base = ground;
  if (ts < min(min(tf, tx), depth)) { n = vec3(0.0, -1.0, 0.0); base = slab; }
  else if (tf < min(tx, depth)) n = vec3(0.0, 1.0, 0.0);
  else if (tx < depth) n = vec3(r.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0);
  float grit = texture(noise, (abs(n.y) > 0.5 ? p.xz : abs(n.x) > 0.5 ? p.zy : p.xy) * 0.5).w - 0.5;
  // Letters stand in the way of nearly everything.
  vec4 m1 = texture(near1, onMap(p.xy + n.xy * 0.05)), m2 = texture(near2, onMap(p.xy + n.xy * 0.08)), m3 = texture(near3, onMap(p.xy + toLight.xy * 0.25));
  float deep = smoothstep(steel.y, -back, p.z);
  float hid = clamp(m1.a * 0.55 + m2.a * 0.6 + m3.a * 0.25, 0.0, 1.0) * mix(0.55, 1.0, deep);
  float key = near(p) * opening(p) * clamp(dot(n, toLight) * 0.86 + 0.14, 0.0, 1.0) * (1.0 - hid * 0.94 * shade);
  float corner = 1.0 - 0.55 * exp(-(steel.x - abs(p.x)) / 0.10) * step(abs(n.x), 0.5);
  corner *= 1.0 - 0.5 * exp(-p.y / 0.09) * step(abs(n.y), 0.5);
  float room = mix(1.0, 0.13, smoothstep(0.0, 0.9, deep)) * (1.0 - hid * 0.8) * corner;
  // Where they stand, no light gets in at all.
  float foot = n.y > 0.5 ? m1.a * exp(-max(p.z - 0.01, 0.0) / 0.028) * shade : 0.0;
  key *= 1.0 - 0.9 * foot;
  room *= 1.0 - 0.8 * foot;
  vec3 c = base * (key * 1.02 + room * 0.26 + grit * 0.05 * (key + room));
  if (n.y > -0.5) c += slab * ground * reddened(p, n) * 0.42 * (1.0 - hid * 0.7);
  // The underside gets back what the white letters throw up at it.
  else c += slab * (m2.a * 0.30 + 0.10) * smoothstep(-back, steel.y, p.z);

  if (a.y > under(a.x) + px && steel.x - abs(a.x) < 0.02) c = base * 0.02;             // the play between slab and wall
  if (solid > 0.5) { o = vec4(shoulder(mix(face, c, mouth)), 1.0); return; }
  float dark = clamp((hid * 0.5 + (1.0 - opening(p)) * 0.4) * mouth * step(a.y, under(a.x)), 0.0, 0.7);
  o = vec4(0.0, 0.0, 0.0, dark);
}`;

/** The slab's front face, laid over everything: painted steel, a crisp lower edge. Its speed is a straight line, so its blur is exact. */
export const pressSlabFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform float travel;      // how far it moves while the shutter is open
void main() {
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 rd = camF + camR * q.x + camU * q.y;
  vec3 a = eye + rd * ((steel.y - eye.z) / rd.z);
  float h = a.y - under(a.x), w = max(lens.z, travel);
  float cover = clamp(h / w + 0.5, 0.0, 1.0) * clamp((steel.x - 0.006 - abs(a.x)) / lens.z + 0.5, 0.0, 1.0);
  float tooth = texture(noise, vec2(a.x, h)).w - 0.5;
  // Satin paint: the lamp is a long soft slope across it, nothing sharper.
  vec2 d = vec2(uv.x - 0.5 - toLight.x * 0.6, (uv.y - 1.05) * 0.8);
  float sheen = exp(-dot(d, d) * 2.6);
  vec3 c = slab * (0.60 + 0.42 * sheen + 0.045 * tooth) + vec3(1.0) * 0.022 * sheen * sheen;
  // It stands on something bright: a little of that comes back up the face.
  c += slab * 0.09 * exp(-max(h, 0.0) / 0.10);
  // The arris: a small chamfer that looks down into the dark, and a hairline above it that catches the lamp.
  float soft = w * 1.2;
  c *= 1.0 - 0.52 * smoothstep(0.020 + soft, 0.020 - soft * 0.2, h);
  c += (slab * 0.6 + 0.05) * smoothstep(soft + 0.004, 0.0, abs(h - 0.0215)) * 0.5;
  c *= 1.0 - 0.35 * smoothstep(0.05, 0.0, steel.x - abs(a.x));
  o = vec4(shoulder(c), 1.0) * cover;
}`;

export const pressVert = `#version 300 es
precision highp float;${skin}
uniform vec3 eye;
${view}
out vec3 at;
out vec2 tex;
out vec4 grad;
out vec3 press;            // scale of the face, dome, how hard this place is squeezed
void main() {
  vec4 f; vec2 s;
  at = foam(f, s);
  // Inverse transpose of the deformation carries gradients from the rest shape to the present.
  float d = max(f.x * f.w - f.y * f.z, 0.2);
  grad = vec4(f.w, -f.z, -f.y, f.x) / d;
  press = vec3(s, (s.x - 1.0) * 2.0);
  tex = pixel;
  gl_Position = project(at);
}`;

export const pressFrag = `#version 300 es
precision highp float;
in vec3 at; in vec2 tex; in vec4 grad; in vec3 press;
out vec4 o;
${light}
uniform sampler2D tiles;
uniform vec3 tilesSize;    // width, height, em per pixel
uniform float grain, gloss;
void main() {
  vec2 uv = tex / tilesSize.xy;
  vec4 e = texture(tiles, uv), dome = texture(tiles, uv + vec2(0.0, 0.5));
  // height² = edge + dome: written this way the normal stays finite right up to the outline.
  float high = max(e.x + press.y * dome.x, 0.0);
  vec2 g = e.yz + press.y * dome.yz;
  g = vec2(dot(grad.xy, g), dot(grad.zw, g));
  float wall = smoothstep(0.0, -0.03, at.z);
  vec3 n = normalize(vec3(-0.5 * press.x * g, (sqrt(high) + 1e-4) * (1.0 - wall)) + vec3(0.0, 1e-5, 0.0));
  vec4 cut = texture(noise, (at.z < -0.0005 ? vec2(tex.x + tex.y, at.z / tilesSize.z) : tex) * tilesSize.z);
  // Pores close where the foam is squeezed.
  float pore = cut.z * grain * (1.0 - 0.5 * clamp(press.z * 1.4, 0.0, 1.0));
  n = normalize(vec3(n.xy + (cut.xy - 0.5) * grain * 0.9, n.z));
  vec3 v = normalize(eye - at);

  float up = max(at.z, 0.0);
  /* neighbours: is there foam higher than this point, close by, further off, towards the lamp? The maps hold height and coverage. */
  vec4 a = texture(near1, onMap(at.xy + n.xy * 0.045)), b = texture(near2, onMap(at.xy + n.xy * 0.10)), c3 = texture(near3, onMap(at.xy + toLight.xy * 0.22));
  float sunk = smoothstep(0.0, -0.20, at.z);
  // A crease is where the ground falls away between two high places.
  float crease = smoothstep(-0.004, 0.040, a.x - up);
  float cleft = smoothstep(-0.02, 0.085, b.x - up);
  float occ = 1.0 - (0.72 * crease + 0.30 * cleft) * shade;
  occ *= 1.0 - (0.35 * wall + 0.55 * sunk) * shade;
  float thrown = smoothstep(0.0, 0.10, texture(near1, onMap(at.xy + toLight.xy * 0.07)).x - up - 0.03) * 0.5 + smoothstep(0.0, 0.12, c3.x - up - 0.05) * 0.3;

  /* the lamp: large, close, up and to the left. Light seeps through foam, so its shadows are never hard and never quite black. */
  float ndl = dot(n, toLight);
  float lam = clamp((ndl + 0.22) / 1.22, 0.0, 1.0);
  lam = lam * lam * (3.0 - 2.0 * lam) * 0.45 + lam * 0.55;
  float key = near(at) * opening(vec3(at.xy, up)) * (1.0 - thrown * shade) * mix(1.0, occ, 0.8);
    float fill = (0.55 + 0.45 * n.z) * (0.72 + 0.28 * n.y) * occ;
  float beneath = 0.55 + 0.45 * smoothstep(0.0, 0.5, under(at.x) - at.y);
  vec3 c = white * (lam * key * 1.20 + fill * beneath * 0.17);
  // Trapped between white walls light bounces on: creases go soft, not black.
  c += white * white * white * (1.0 - occ) * 0.055;

  /* the slab's red, and the floor's grey, on what faces them */
  c += slab * white * reddened(vec3(at.xy, up), n) * 0.55 * mix(1.0, occ, 0.7);
  c += ground * white * 0.10 * clamp(-n.y, 0.0, 1.0) * exp(-at.y / 0.35) * occ;

  /* a wide, dull highlight: thrown silicone, not varnish */
  vec3 h = normalize(v + toLight);
  float nh = clamp(dot(n, h), 0.0, 1.0);
  c += vec3(1.0) * gloss * key * (0.10 * pow(nh, 14.0) + 0.05 * pow(nh, 46.0));
  c *= 1.0 - 0.42 * pore;
  o = vec4(shoulder(c), 1.0);
}`;

