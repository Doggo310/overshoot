import { glslKit, quadVert, type GL, type Tex } from '../../core';

/**
 * The shutter of this book. A few exposures are added up, and every place also remembers how far it came since
 * the exposure before. In the end each pixel is drawn out over just that gap, so the exposures close up into
 * one smear instead of standing beside each other. Alpha is not cover but weight: a thin red edge keeps its
 * colour while it crosses white paper.
 */
export class LeafFilm {
  private g: GL;
  private one: { fbo: WebGLFramebuffer; colour: Tex; way: Tex; depth: WebGLRenderbuffer | null };
  private all: { fbo: WebGLFramebuffer; colour: Tex; way: Tex; depth: WebGLRenderbuffer | null };
  private add;
  private print;
  private size = '';

  constructor(g: GL) {
    this.g = g;
    const { gl } = g;
    const make = (deep: boolean) => ({ fbo: gl.createFramebuffer()!, colour: { tex: gl.createTexture()!, width: 0, height: 0 }, way: { tex: gl.createTexture()!, width: 0, height: 0 }, depth: deep ? gl.createRenderbuffer() : null });
    this.one = make(true);
    this.all = make(false);
    this.add = g.program(quadVert, `#version 300 es
precision highp float;
uniform sampler2D colour, way;
uniform float weight;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 w;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); o = texelFetch(colour, p, 0) * weight; w = texelFetch(way, p, 0) * weight; }`);
    this.print = g.program(quadVert, `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D colour, way;
uniform float looks, reach;
out vec4 o;
${glslKit}
void main() {
  vec2 px = 1.0 / vec2(textureSize(colour, 0));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  // What is fast has the say over what stands still behind it, also just outside of where it was seen.
  vec4 w = textureLod(way, uv, 0.0);
  vec2 r = reach * px;
  w += textureLod(way, uv + r, 0.0) + textureLod(way, uv - r, 0.0) + textureLod(way, uv + vec2(r.x, -r.y), 0.0) + textureLod(way, uv - vec2(r.x, -r.y), 0.0);
  vec2 v = w.xy / max(w.z, 1e-3);
  vec4 c = textureLod(colour, uv, 0.0);
  if (dot(v, v) > 0.25) {
    // A little more than the gap: the exposures are not spaced quite evenly, because each is shifted within the pixel.
    v *= 1.0 + 1.4 / length(v);
    c *= 0.5;
    float sum = 0.5;
    for (int i = 0; i < 16; i++) {
      if (float(i) >= looks) break;
      float s = (float(i) + grain) / looks - 0.5;
      c += textureLod(colour, uv + v * s * px, 0.0);
      sum += 1.0;
    }
    c /= sum;
  }
  o = vec4(toSrgb(c.rgb / max(c.a, 1e-4)) + dither(gl_FragCoord.xy), 1.0);
}`);
  }

  private fit(w: number, h: number) {
    const { gl, half } = this.g;
    if (this.size === `${w} ${h}`) return;
    this.size = `${w} ${h}`;
    for (const t of [this.one, this.all]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      [t.colour, t.way].forEach((x, i) => {
        gl.bindTexture(gl.TEXTURE_2D, x.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, i ? gl.COLOR_ATTACHMENT1 : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.tex, 0);
      });
      if (t.depth) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
      }
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
  }

  /** `reach` is half the widest gap between two exposures, in pixels. `scene` draws exposure i of n: linear light times its weight, and beside it the way it came. */
  expose(n: number, looks: number, reach: number, scene: (i: number) => void) {
    const { g } = this, { gl, canvas } = g;
    const { width: w, height: h } = canvas;
    this.fit(w, h);
    const open = (fbo: WebGLFramebuffer, clear: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      if (clear) gl.clear(clear);
    };
    open(this.all.fbo, gl.COLOR_BUFFER_BIT);
    for (let i = 0; i < n; i++) {
      g.blend('off');
      open(this.one.fbo, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene(i);
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      open(this.all.fbo, 0);
      this.add.use({ colour: this.one.colour, way: this.one.way, weight: 1 / n });
      g.draw();
    }
    g.blend('off');
    g.begin(null);
    this.print.use({ colour: this.all.colour, way: this.all.way, looks: g.half ? looks : 0, reach });
    g.draw();
  }

  dispose() {
    const { gl } = this.g;
    for (const t of [this.one, this.all]) {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.colour.tex);
      gl.deleteTexture(t.way.tex);
      if (t.depth) gl.deleteRenderbuffer(t.depth);
    }
  }
}
