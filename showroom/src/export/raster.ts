/**
 * Live DOM as pixels. The browser will not hand over what it has painted, but it will paint an SVG
 * that carries a copy of the same elements, and that picture may be read back. The copy has to bring
 * everything with it: canvases as images, and the slices of the web fonts its letters use.
 */
const base64 = (b: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result));
  r.onerror = () => no(r.error);
  r.readAsDataURL(b);
});

interface Slice { family: string; css: string; url: string; has(code: number): boolean }
let slices: Promise<Slice[]> | null = null;
/** The @font-face rules this page loaded, by what they cover. */
const catalogue = () => (slices ??= (async () => {
  const out: Slice[] = [];
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const v = (n: string) => r.style.getPropertyValue(n);
      const src = /url\(["']?([^"')]+)/.exec(v('src'))?.[1];
      if (!src) continue;
      const ranges = v('unicode-range').split(',').filter(Boolean).map((s) => s.trim().slice(2).split('-').map((x) => parseInt(x, 16)));
      out.push({
        family: v('font-family').replace(/["']/g, ''),
        css: `font-family:${v('font-family')};font-style:${v('font-style') || 'normal'};font-weight:${v('font-weight') || '400'};${ranges.length ? `unicode-range:${v('unicode-range')};` : ''}`,
        url: new URL(src, sheet.href ?? location.href).href,
        has: (c) => !ranges.length || ranges.some(([a, z = a]) => c >= a && c <= z),
      });
    }
  }
  return out;
})());

const data = new Map<string, Promise<string>>();
const embed = (url: string) => {
  if (!data.has(url)) data.set(url, fetch(url).then((r) => r.blob()).then(base64));
  return data.get(url)!;
};

interface Fonts { css: string; /** One letter of every font file, to prove that it has arrived. */ proof: { family: string; ch: string }[] }
const CELL = 24;
/** Everything the text under `root` needs, as one style sheet. */
async function fontsFor(root: HTMLElement): Promise<Fonts> {
  // Letters only: a full stop is too little ink to be proof of anything.
  const chars = [...new Set([...(root.textContent ?? '')].map((c) => c.codePointAt(0)!))];
  const letters = chars.filter((c) => /[\p{L}\p{N}]/u.test(String.fromCodePoint(c)));
  const families = new Set<string>();
  for (const el of root.querySelectorAll('*')) {
    if ([...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue!.trim())) {
      for (const f of getComputedStyle(el).fontFamily.split(',')) families.add(f.trim().replace(/["']/g, ''));
    }
  }
  const need = (await catalogue()).filter((s) => families.has(s.family) && chars.some(s.has));
  return {
    css: (await Promise.all(need.map(async (s) => `@font-face{${s.css}src:url("${await embed(s.url)}")}`))).join(''),
    proof: need.flatMap((s) => { const c = letters.find(s.has); return c === undefined ? [] : [{ family: s.family, ch: String.fromCodePoint(c) }]; }),
  };
}

/** Draws the element into `ctx`, exactly as large as it was laid out. */
export function createRaster(width: number, height: number) {
  let fonts: Promise<Fonts> | null = null;
  let known = '';
  const img = new Image();
  const probe = Object.assign(document.createElement('canvas'), { height: CELL }).getContext('2d', { willReadFrequently: true })!;
  return async (root: HTMLElement, ctx: CanvasRenderingContext2D) => {
    const text = root.textContent ?? '';
    if (text !== known) { known = text; fonts = fontsFor(root); }
    const copy = root.cloneNode(true) as HTMLElement;
    const live = root.querySelectorAll('canvas');
    copy.querySelectorAll('canvas').forEach((c, i) => {
      const still = document.createElement('img');
      still.style.cssText = c.style.cssText;
      if (live[i].width && live[i].height) still.src = live[i].toDataURL();
      c.replaceWith(still);
    });
    copy.style.cssText += `position:absolute;left:0;top:0;width:${width}px;height:${height}px;visibility:visible;`;
    const box = document.createElement('div');
    box.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    box.style.cssText = `position:relative;width:${width}px;height:${height}px;overflow:hidden`;
    const style = document.createElement('style');
    const { css, proof } = await fonts!;
    style.textContent = css;
    box.append(style, copy);
    // The proof stands under the picture, where it is drawn but never copied.
    const strip = document.createElement('div');
    strip.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    strip.style.cssText = `position:absolute;left:0;top:${height}px;height:${CELL}px`;
    proof.forEach(({ family, ch }, i) => {
      const cell = document.createElement('span');
      // No fallback: until the font is there, nothing or a blank box stands here.
      cell.style.cssText = `position:absolute;left:${i * CELL}px;top:0;width:${CELL}px;height:${CELL}px;overflow:hidden;font:20px/${CELL}px "${family}";color:#000`;
      cell.textContent = ch;
      strip.append(cell);
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + CELL}"><foreignObject width="100%" height="100%">${new XMLSerializer().serializeToString(box)}${new XMLSerializer().serializeToString(strip)}</foreignObject></svg>`;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    // decode() does not wait for fonts inside the picture; letters stay invisible until theirs is in.
    if (proof.length) {
      probe.canvas.width = proof.length * CELL;
      const giveUp = performance.now() + 8000;
      for (;;) {
        probe.clearRect(0, 0, probe.canvas.width, CELL);
        probe.drawImage(img, 0, height, probe.canvas.width, CELL, 0, 0, probe.canvas.width, CELL);
        const d = probe.getImageData(0, 0, probe.canvas.width, CELL).data;
        const inked = proof.map(() => false);
        for (let i = 3; i < d.length; i += 4) if (d[i] > 100) inked[Math.floor((((i - 3) / 4) % probe.canvas.width) / CELL)] = true;
        if (inked.every(Boolean)) break;
        if (performance.now() > giveUp) throw new Error('raster-fonts');
        await new Promise((f) => setTimeout(f, 12));
      }
    }
    ctx.drawImage(img, 0, 0, width, height, 0, 0, width, height);
  };
}
