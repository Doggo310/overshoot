import { GL, quadVert, rgba, type Mesh, type Target, type Tex } from '../../core';

/**
 * The dots, drawn as what a shutter sees of them: a disc that travels in a straight line while it is open covers every point
 * for as long as the chord through that point is long. Coverage of the plain and of the highlighted dots goes into two
 * channels, the greater one winning, so that a crowd in motion shows no seams; colour comes afterwards, in one go.
 */
const tallyVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 run;    // where the dot is when the shutter opens and when it closes, px
layout(location = 2) in vec2 kind;   // radius in px, 1 for the highlighted ones
uniform vec2 size;
out vec2 at;
out vec3 dot_;
void main() {
  vec2 d = run.zw - run.xy;
  float l = length(d);
  vec2 u = l > 0.001 ? d / l : vec2(1.0, 0.0);
  at = corner * vec2(l * 0.5 + kind.x + 1.5, kind.x + 1.5);
  dot_ = vec3(kind.x, l, kind.y);
  vec2 p = (run.xy + run.zw) * 0.5 + u * at.x + vec2(-u.y, u.x) * at.y;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const tallyFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec3 dot_;
out vec4 o;
void main() {
  float r = dot_.x, l = dot_.y, d = abs(at.y);
  float still = clamp(0.5 - (length(at) - r), 0.0, 1.0);
  float h = sqrt(max(r * r - d * d, 0.0)), half_ = max(l, 0.5) * 0.5;
  float seen = clamp((min(at.x + h, half_) - max(at.x - h, -half_)) / (half_ * 2.0), 0.0, 1.0) * clamp(0.5 - (d - r), 0.0, 1.0);
  // Light adds up faster than paint: a smear is brighter than its share of the time.
  float c = mix(still, pow(seen, 0.62), smoothstep(0.6, 1.8, l));
  o = dot_.z > 0.5 ? vec4(0.0, c, 0.0, 1.0) : vec4(c, 0.0, 0.0, 1.0);
}`;
const tallyMix = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D dots, words;
uniform vec4 ground, ink, hot;       // premultiplied
void main() {
  vec4 c = texture(dots, uv), w = texture(words, vec2(uv.x, 1.0 - uv.y));
  vec4 k = mix(mix(ground, ink, c.r), hot, c.g);
  o = k * (1.0 - w.a) + w;
}`;

export interface TallyLine { font: string; paint: string; said: string; x: number; y: number; size: number; shown: number; align: CanvasTextAlign }

export class TallyPaint {
  private g: GL;
  private dots;
  private mix;
  private crowd: Target;
  private mesh: Mesh | null = null;
  private room = 0;
  private words: Tex | null = null;
  private wrote = '';
  /** Small print is set by the browser, on a sheet that lies over the dots. */
  private sheet = document.createElement('canvas');
  readonly pen = this.sheet.getContext('2d')!;
  /** x0, y0, x1, y1 of every dot in device pixels; radius and kind. */
  run = new Float32Array(0);
  kind = new Float32Array(0);

  constructor(canvas: HTMLCanvasElement) {
    this.g = new GL(canvas);
    this.dots = this.g.program(tallyVert, tallyFrag);
    this.mix = this.g.program(quadVert, tallyMix);
    this.crowd = this.g.target(4, 4, { linear: false });
  }

  /** Make room for n dots. */
  seat(n: number) {
    if (n === this.room) return;
    this.mesh?.dispose();
    this.room = n;
    this.run = new Float32Array(n * 4);
    this.kind = new Float32Array(n * 2);
    this.mesh = n ? this.g.mesh({
      corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) },
      run: { size: 4, data: this.run, instanced: true },
      kind: { size: 2, data: this.kind, instanced: true },
    }, ['corner', 'run', 'kind']) : null;
  }

  private write(lines: readonly TallyLine[], bullet: readonly number[] | null, px: number, ink: string) {
    const { g, sheet, pen } = this, { width: W, height: H } = g.canvas;
    const key = JSON.stringify([W, H, px, bullet, ink, lines]);
    if (key === this.wrote && this.words) return;
    this.wrote = key;
    if (sheet.width !== W || sheet.height !== H) { sheet.width = W; sheet.height = H; }
    pen.setTransform(px, 0, 0, px, 0, 0);
    pen.clearRect(0, 0, W, H);
    pen.textBaseline = 'alphabetic';
    for (const l of lines) {
      pen.font = l.font; pen.fillStyle = l.paint; pen.textAlign = l.align;
      if (l.shown >= 1) { pen.fillText(l.said, l.x, l.y); continue; }
      // It comes up from behind its own baseline, and goes down behind it.
      pen.save();
      pen.beginPath();
      pen.rect(0, l.y - l.size * 1.05, W / px, l.size * 1.32);
      pen.clip();
      pen.fillText(l.said, l.x, l.y + (1 - l.shown) * l.size * 1.3);
      pen.restore();
    }
    if (bullet) { pen.fillStyle = ink; pen.beginPath(); pen.arc(bullet[0], bullet[1], bullet[2], 0, Math.PI * 2); pen.fill(); }
    const { gl } = g;
    if (!this.words) { this.words = g.texture(sheet, { linear: false }); return; }
    gl.bindTexture(gl.TEXTURE_2D, this.words.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  draw(n: number, windows: readonly (readonly number[])[], lines: readonly TallyLine[], bullet: readonly number[] | null, px: number, paints: { ground: string; ink: string; hot: string }) {
    const { g, crowd } = this, { gl } = g, { width: W, height: H } = g.canvas;
    this.write(lines, bullet, px, paints.ink);
    g.resize(crowd, W, H);
    g.blend('off');
    g.begin(crowd);
    if (n && this.mesh) {
      this.mesh.update('run', this.run);
      this.mesh.update('kind', this.kind);
      this.dots.use({ size: [W, H] });
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      g.draw(this.mesh, gl.TRIANGLE_STRIP, n);
      gl.blendEquation(gl.FUNC_ADD);
      g.blend('off');
    }
    // Windows in the crowd: what moves passes behind a name.
    gl.enable(gl.SCISSOR_TEST);
    for (const [x, y, w, h] of windows) {
      gl.scissor(Math.round(x * px), H - Math.round((y + h) * px), Math.max(0, Math.round(w * px)), Math.max(0, Math.round(h * px)));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.SCISSOR_TEST);
    const paint = (css: string) => { const [r, gr, b, a] = rgba(css); return [r * a, gr * a, b * a, a]; };
    g.begin(null);
    this.mix.use({ dots: crowd, words: this.words!, ground: paint(paints.ground), ink: paint(paints.ink), hot: paint(paints.hot) });
    g.draw();
  }

  dispose() { this.g.dispose(); }
}
