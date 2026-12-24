import type { Ease, ScoreEdit } from '../../../src/core';
import type { Session } from '../session';
import { googleFonts, publish, type Used } from './fonts';

/** Writes the call that reproduces what is on the stage. Only what differs from the piece's defaults. */
export type Style = 'js' | 'react' | 'html';

const num = (n: number) => String(Number(n.toFixed(4)));
const str = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const ident = (k: string) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : str(k));
const curve = (e: Ease) => (typeof e === 'string' ? str(e) : 'spring' in e ? `{ spring: [${e.spring.map(num).join(', ')}] }` : `[${e.map(num).join(', ')}]`);

function literal(v: unknown): string {
  if (typeof v === 'string') return str(v);
  if (typeof v === 'number') return num(v);
  if (Array.isArray(v)) return `[${v.map(literal).join(', ')}]`;
  if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${ident(k)}: ${literal(x)}`).join(', ')} }`;
  return String(v);
}
function score(e: ScoreEdit, pad: string): string {
  const out = ['{'];
  const line = (depth: number, s: string) => out.push(pad + '  '.repeat(depth) + s);
  if (e.hold !== undefined) line(1, `hold: ${num(e.hold)},`);
  if (e.end !== undefined) line(1, `end: ${num(e.end)},`);
  if (e.tracks) {
    line(1, 'tracks: {');
    for (const [id, t] of Object.entries(e.tracks)) {
      line(2, `${ident(id)}: {`);
      if (t.each !== undefined) line(3, `each: ${num(t.each)},`);
      if (t.keys) {
        line(3, 'keys: [');
        for (const k of t.keys) line(4, `{ t: ${num(k.t)}, v: ${num(k.v)}${k.e === undefined ? '' : `, e: ${curve(k.e)}`} },`);
        line(3, '],');
      }
      line(2, '},');
    }
    line(1, '},');
  }
  out.push(`${pad}}`);
  return out.join('\n');
}

/** Everything in force that the library would not do by itself, so the paste looks like the stage. */
export function difference(session: Session): { options: [string, unknown][]; edit?: ScoreEdit; fonts: Used[] } {
  const { def } = session.entry.create;
  const shipped: Record<string, unknown> = { speed: 1, exit: false, loop: false, rest: 0.6, trigger: 'visible', seed: 1 };
  for (const [k, p] of Object.entries(def.params as Record<string, { default: unknown }>)) shipped[k] = p.default;
  const fonts: Used[] = [];
  const options: [string, unknown][] = [];
  for (const [k, d] of Object.entries(shipped)) {
    let v = session.value(k);
    if (def.params[k]?.kind === 'font' && typeof v === 'string') {
      const p = publish(v);
      v = p.font;
      fonts.push(...p.from);
    }
    // A scene of the showroom or a file picked here has no address anybody else could use.
    if (def.params[k]?.kind === 'media' && /^(scene|blob):/.test(String(v))) v = `./${k}.${/#video$/.test(String(v)) ? 'mp4' : 'jpg'}`;
    if (v !== undefined && JSON.stringify(v) !== JSON.stringify(d)) options.push([k, v]);
  }
  // The piece's own parameters first, playback last.
  const late = ['speed', 'exit', 'loop', 'rest', 'trigger', 'seed'];
  options.sort((a, b) => late.indexOf(a[0]) - late.indexOf(b[0]));
  return { options, edit: session.edit(), fonts };
}

/** What a second file needs to know to look the same: the stylesheet with the fonts in use. */
export const fontLink = (session: Session) => googleFonts(difference(session).fonts);

export function callCode(session: Session, style: Style): string {
  const { id, name } = session.entry;
  const { options, edit, fonts } = difference(session);
  const list = (pad: string) => {
    const body = options.map(([k, v]) => `${pad}  ${ident(k)}: ${literal(v)},`);
    if (edit) body.push(`${pad}  score: ${score(edit, `${pad}  `)},`);
    return body.length ? `, {\n${body.join('\n')}\n${pad}}` : '';
  };
  if (style === 'html') {
    const href = googleFonts(fonts);
    const text = Object.entries(session.entry.create.def.params as Record<string, { kind: string }>).find(([, p]) => p.kind === 'text')?.[0];
    const title = String((text && session.value(text)) || name).split('\n')[0].replace(/[<>&]/g, '');
    return `<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${href ? `<link rel="stylesheet" href="${href.replaceAll('&', '&amp;')}">\n` : ''}<style>
  body { margin: 0; }
  #stage { height: 480px; }
</style>
</head>
<body>

<div id="stage"></div>

<!-- 要經過本機伺服器開啟（例如 npx serve），直接點兩下檔案不會動 -->
<script type="module">
  import { ${id} } from './overshoot/${id}.js';

  ${id}('#stage'${list('  ')});
</script>

</body>
</html>
`;
  }
  const names = [...new Set(fonts.map((f) => `${f.family} ${f.weight}`))];
  const note = names.length ? `// 字體：Google Fonts 的 ${names.join('、')}\n` : '';
  if (style === 'js') return `${note}import { ${id} } from './overshoot/${id}.js';\n\nconst piece = ${id}('#stage'${list('')});\n`;
  const props = options.map(([k, v]) => {
    if (v === true) return `      ${k}`;
    if (typeof v === 'string' && !/["\\\n{}<>&]/.test(v)) return `      ${k}="${v}"`;
    return `      ${k}={${literal(v)}}`;
  });
  if (edit) props.push(`      score={${score(edit, '      ')}}`);
  return `${note}import { Overshoot } from './overshoot/react';\nimport { ${id} } from './overshoot/${id}';\n\nexport function Title() {\n  return (\n    <Overshoot\n      of={${id}}\n${props.map((p) => `${p}\n`).join('')}      style={{ height: 480 }}\n    />\n  );\n}\n`;
}
