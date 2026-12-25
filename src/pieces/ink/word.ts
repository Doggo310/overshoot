import { distanceField, fontAt, graphemes, isCjk, measurer } from '../../core';

/** The word as a shape in the tank, in units in which every stage has the same area. */
export interface InkWord {
  /** Stage in units; 0, 0 is its middle, y points up. */
  wide: number;
  tall: number;
  /** Signed distance to the letters, negative inside, in units. Row 0 is the foot of the stage. */
  w: number;
  h: number;
  sd: Float32Array;
  /** Half the width of a usual stroke. */
  stroke: number;
  glyphs: number;
}

/** Ways of breaking a text into lines. On a tall stage a single word may be stacked. */
function inkBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const dense = isCjk(given[0].replace(/\s/g, '')[0]) || !/\s/.test(given[0]);
  const free = dense && ([...given[0]].some(isCjk) || tall);
  const parts = free ? graphemes(given[0]).filter((c) => c.trim()) : given[0].split(/\s+/);
  const out: string[][] = [], glue = free ? '' : ' ';
  for (let rows = 1; rows <= Math.min(8, parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let r = 0; r < rows; r++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - r - 1 && line.length + glue.length + parts[i].length * 0.5 <= left / (rows - r)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines);
  }
  return out;
}

export function inkWord(width: number, height: number, text: string, font: string): InkWord {
  const tall = Math.sqrt((1.6 * height) / width), wide = 1.6 / tall, px = 100;
  const pen = measurer(font, px), said = text.trim();
  const boxW = wide * 0.9, boxH = tall * (tall > wide ? 0.74 : 0.7);
  type Row = { line: string; left: number; right: number; up: number; down: number };
  let best: { size: number; rows: Row[]; high: number; gap: number } | null = null;
  for (const lines of said ? inkBreaks(said, tall > wide * 1.05) : []) {
    const rows = lines.map((line) => {
      const m = pen.measureText(line);
      return { line, left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent };
    });
    const gap = rows.length > 1 ? 13 : 0, w = Math.max(1, ...rows.map((r) => r.left + r.right));
    const high = Math.max(1, rows.reduce((s, r) => s + r.up + r.down, 0) + gap * (rows.length - 1)), size = Math.min(boxW / w, boxH / high);
    /* A Latin word is only broken when it would be tiny in one piece. */
    const torn = rows.length > 1 && !/\s/.test(said) && ![...said].some(isCjk) ? 2.15 : 1.04;
    if (!best || size > best.size * (best.rows.length > 1 ? 1.04 : torn)) best = { size, rows, high, gap };
  }
  const long = Math.min(1280, Math.max(1080, Math.round(Math.max(width, height) * 1.25)));
  const w = wide >= tall ? long : Math.round((long * wide) / tall), h = wide >= tall ? Math.round((long * tall) / wide) : long, k = w / wide;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const mid = tall * 0.015;                        // a little high: the fingers want room below
  if (best) {
    const s = best.size * k, head = h / 2 - mid * k - (best.high * s) / 2;
    ctx.font = fontAt(font, px * s);
    ctx.textBaseline = 'alphabetic';
    let y = head;
    for (const r of best.rows) {
      ctx.fillText(r.line, w / 2 - ((r.right - r.left) * s) / 2, y + r.up * s);
      y += (r.up + r.down + best.gap) * s;
    }
  } else {
    /* nothing written: a ring */
    const r = Math.min(boxW, boxH) / 2;
    ctx.lineWidth = r * 0.42 * k;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - mid * k, r * 0.79 * k, 0, 7);
    ctx.stroke();
  }
  const rgba = ctx.getImageData(0, 0, w, h).data, data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(h - 1 - y) * w + x] = rgba[(y * w + x) * 4 + 3];
  const sd = distanceField({ data, width: w, height: h });
  /* The distance is told from pixels and keeps their steps; drawn out by the water they would show as a comb. Hairlines keep their weight. */
  const own = sd.slice();
  for (const [step, row, run] of [[1, w, h], [w, 1, w]]) for (let b = 0; b < run; b++) for (let pass = 0; pass < 2; pass++) {
    let n = b * row, before = sd[n];
    for (let i = step === 1 ? w : h; i > 1; i--, n += step) { const here = sd[n]; sd[n] = (before + 2 * here + sd[n + step]) / 4; before = here; }
  }
  for (let i = 0; i < sd.length; i++) sd[i] = Math.max(own[i] - 0.2, Math.min(own[i] + 0.12, sd[i]));
  for (let i = 0; i < sd.length; i++) sd[i] = Math.max(-0.3, Math.min(0.3, sd[i] / k));
  /* In a stroke of half width s the mean depth is s / 2. */
  let deep = 0, inside = 0;
  for (let i = 0; i < sd.length; i += 7) if (sd[i] < 0) { deep -= sd[i]; inside++; }
  return { wide, tall, w, h, sd, stroke: inside ? (2 * deep) / inside : 0.05, glyphs: Math.max(1, graphemes(said.replace(/\s/g, '')).length) };
}
