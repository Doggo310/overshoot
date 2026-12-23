#!/usr/bin/env node
/*
 One piece, one file. Turns src/pieces/<id>/ into self-contained source someone can paste into
 their own project: <id>.ts (types and comments kept) and <id>.js (types erased in place, so the
 formatting stays the author's). Written to showroom/public/src-dist/, and copied into examples/.

   node tools/bundle.mjs            every piece
   node tools/bundle.mjs ambiform   only these (the manifest keeps the others)
   --no-check                       skip the type check (while iterating)

 How: the TypeScript checker says which top-level statement every identifier points at. Starting
 from the piece, only statements that are really reached are kept, modules are put in dependency
 order, and import lines disappear. Anything that cannot be concatenated safely is an error with a
 file name and line, never a guess.
*/
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile, access, copyFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import ts from 'ts5';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const OUT = join(ROOT, 'showroom/public/src-dist');
const K = ts.SyntaxKind;
const rel = (f) => relative(ROOT, f);
const exists = (f) => access(f).then(() => true, () => false);

class BundleError extends Error {}
const fail = (node, why) => {
  const file = node.getSourceFile();
  const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
  throw new BundleError(`${rel(file.fileName)}:${line + 1}  ${why}`);
};

/* ------------------------------------------------------------------ edits on the original text */

/** Apply [from, to, replacement] edits to a slice of the source. */
function cutUp(text, from, to, edits) {
  let out = '';
  let at = from;
  for (const [a, b, put] of edits.filter((e) => e[0] >= from && e[1] <= to).sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    if (a < at) throw new Error(`overlapping edits near "${text.slice(a, b)}"`);
    out += text.slice(at, a) + put;
    at = b;
  }
  return out + text.slice(at, to);
}

const isTypeOnly = (s) => ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || !!s.modifiers?.some((m) => m.kind === K.DeclareKeyword);

/** Edits that remove every trace of TypeScript from a statement and leave the rest untouched. */
function erase(root, file) {
  const text = file.text;
  const edits = [];
  const cut = (a, b, put = '') => edits.push([a, b, put]);
  const angle = (list) => cut(list.pos - 1, text.indexOf('>', list.end) + 1);
  const wholeLine = (n) => {
    let a = n.getFullStart();
    if (text[a] !== '\n') a = n.getStart(file);
    cut(a, n.end);
  };
  const modifiers = (n) => {
    for (const m of n.modifiers ?? []) {
      if (ts.isDecorator(m)) fail(m, 'decorators are not supported');
      if (![K.PrivateKeyword, K.PublicKeyword, K.ProtectedKeyword, K.ReadonlyKeyword, K.OverrideKeyword, K.AbstractKeyword, K.DeclareKeyword].includes(m.kind)) continue;
      let end = m.end;
      while (/\s/.test(text[end])) end++;
      cut(m.getStart(file), end);
    }
  };
  const plain = (e) => {
    // An expression that can stand without the parentheses its type assertion needed.
    while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e)) e = e.expression;
    if (e.flags & ts.NodeFlags.OptionalChain) return false;
    return ts.isIdentifier(e) || ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isCallExpression(e) || ts.isParenthesizedExpression(e) || e.kind === K.ThisKeyword;
  };
  const walk = (n) => {
    if (n.kind !== K.ExpressionWithTypeArguments && ts.isTypeNode(n)) return;
    if (ts.isEnumDeclaration(n) || ts.isModuleDeclaration(n)) fail(n, 'enums and namespaces cannot be erased to JavaScript');
    if (n !== root && isTypeOnly(n)) return wholeLine(n);
    if (ts.isIndexSignatureDeclaration(n)) return wholeLine(n);
    if ((ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n) || ts.isConstructorDeclaration(n)) && !n.body) return wholeLine(n);
    if (ts.isPropertyDeclaration(n) && n.modifiers?.some((m) => m.kind === K.DeclareKeyword || m.kind === K.AbstractKeyword)) return wholeLine(n);

    if (ts.canHaveModifiers(n)) modifiers(n);
    if (n.typeParameters) angle(n.typeParameters);
    if (n.typeArguments) angle(n.typeArguments);
    if (ts.isParameter(n) || ts.isPropertyDeclaration(n) || ts.isVariableDeclaration(n)) {
      const end = n.type?.end ?? (n.questionToken ?? n.exclamationToken)?.end;
      if (end) cut(n.name.end, end);
    } else if (ts.isFunctionLike(n)) {
      if (n.questionToken) cut(n.questionToken.getStart(file), n.questionToken.end);
      if (n.type) cut(text.lastIndexOf(')', n.type.pos) + 1, n.type.end);
      const self = n.parameters[0];
      if (self?.name.text === 'this') {
        cut(self.getStart(file), n.parameters[1]?.getStart(file) ?? self.end);
        n.parameters.slice(1).forEach(walk);
        if (n.body) walk(n.body);
        return;
      }
    }
    if (ts.isConstructorDeclaration(n)) {
      const props = n.parameters.filter((p) => p.modifiers?.length).map((p) => p.name.text);
      if (props.length) {
        const first = n.body.statements[0];
        const isSuper = first && ts.isExpressionStatement(first) && first.expression.expression?.kind === K.SuperKeyword;
        const at = isSuper ? first.end : n.body.getStart(file) + 1;
        const near = first ?? n.body;
        const lineStart = text.lastIndexOf('\n', near.getStart(file)) + 1;
        const pad = /^\s*/.exec(text.slice(lineStart))[0];
        const oneLine = !first || !text.slice(n.body.getStart(file), first.getStart(file)).includes('\n');
        cut(at, at, props.map((p) => (oneLine ? ` this.${p} = ${p};` : `\n${pad}this.${p} = ${p};`)).join('') + (oneLine && !first ? ' ' : ''));
      }
    }
    if (ts.isHeritageClause(n) && n.token === K.ImplementsKeyword) {
      cut(n.getFullStart(), n.end);
      return;
    }
    if (ts.isAsExpression(n) || ts.isSatisfiesExpression(n) || ts.isNonNullExpression(n)) cut(n.expression.end, n.end);
    if (ts.isTypeAssertionExpression?.(n)) fail(n, 'write "x as T" instead of "<T>x"');
    if (ts.isParenthesizedExpression(n)) {
      const e = n.expression;
      if ((ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isNonNullExpression(e)) && plain(e) && !ts.isNewExpression(n.parent)) {
        cut(n.getStart(file), n.getStart(file) + 1);
        cut(n.end - 1, n.end);
      }
    }
    ts.forEachChild(n, walk);
  };
  walk(root);
  return edits;
}

/* ------------------------------------------------------------------ who needs whom */

/** Every top-level statement of the project's own modules, with what it declares and refers to. */
function graph(program) {
  const checker = program.getTypeChecker();
  const units = new Map(); // statement -> unit
  const home = new Map(); // symbol -> unit
  const own = (f) => !f.isDeclarationFile && f.fileName.startsWith(ROOT) && !f.fileName.includes('/node_modules/');

  for (const file of program.getSourceFiles().filter(own)) {
    const [bad] = program.getSyntacticDiagnostics(file);
    if (bad) throw new BundleError(`${rel(file.fileName)}  ${ts.flattenDiagnosticMessageText(bad.messageText, ' ')}`);
    let first = true;
    for (const s of file.statements) {
      if (ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) continue;
      const names = [];
      const declare = (d) => {
        if (ts.isIdentifier(d.name)) { names.push(d.name.text); home.set(checker.getSymbolAtLocation(d.name), null); }
        else d.name.elements.forEach((e) => e.name && declare(e));
      };
      const decls = ts.isVariableStatement(s) ? s.declarationList.declarations : s.name ? [s] : [];
      decls.forEach(declare);
      const u = { s, file, names, first, refs: null };
      first = false;
      units.set(s, u);
      const claim = (d) => (ts.isIdentifier(d.name) ? home.set(checker.getSymbolAtLocation(d.name), u) : d.name.elements.forEach((e) => e.name && claim(e)));
      decls.forEach(claim);
    }
  }

  const checked = new Set();
  /** Imports a single file cannot express. */
  const checkImports = (file) => {
    if (checked.has(file)) return;
    checked.add(file);
    for (const s of file.statements) {
      if (ts.isExportAssignment(s)) fail(s, 'default exports are not allowed; export the piece by name');
      if (!ts.isImportDeclaration(s)) continue;
      const from = s.moduleSpecifier.text;
      if (!from.startsWith('.')) fail(s, `imports the package "${from}"; pieces have no dependencies`);
      if (!s.importClause) fail(s, `side-effect import of "${from}"`);
      if (s.importClause.name) fail(s, 'default import');
      if (s.importClause.namedBindings && ts.isNamespaceImport(s.importClause.namedBindings)) fail(s, '"import * as" cannot be flattened; import names');
    }
  };

  const refsOf = (u) => {
    if (u.refs) return u.refs;
    checkImports(u.file);
    u.refs = { value: new Set(), type: new Set(), globals: new Map(), renames: [] };
    const see = (id, asType) => {
      const p = id.parent;
      const shorthand = ts.isShorthandPropertyAssignment(p) && p.name === id;
      let sym = shorthand ? checker.getShorthandAssignmentValueSymbol(p) : checker.getSymbolAtLocation(id);
      if (!sym) return;
      if (sym.flags & ts.SymbolFlags.Alias) {
        const real = checker.getAliasedSymbol(sym);
        if (real.name === 'unknown' || !real.declarations) fail(id, `"${id.text}" does not resolve to anything`);
        if (real.name !== id.text) u.refs.renames.push([id.getStart(u.file), id.end, shorthand ? `${id.text}: ${real.name}` : real.name]);
        sym = real;
      }
      const target = home.get(sym);
      if (target) { if (target !== u) (asType ? u.refs.type : u.refs.value).add(target); return; }
      const d = sym.declarations?.[0];
      if (d && program.isSourceFileDefaultLibrary(d.getSourceFile()) && !(ts.isPropertyAccessExpression(p) && p.name === id) && !ts.isPropertyAssignment(p)) {
        if (d.parent.kind === K.SourceFile || ts.isVariableDeclaration(d)) u.refs.globals.set(id.text, id);
      }
    };
    const walk = (n, asType) => {
      if (n.kind === K.ImportType) fail(n, 'import() types cannot be flattened');
      if (ts.isCallExpression(n) && n.expression.kind === K.ImportKeyword) fail(n, 'dynamic import');
      if (n.kind !== K.ExpressionWithTypeArguments && ts.isTypeNode(n)) asType = true;
      if (ts.isHeritageClause(n) && n.token === K.ImplementsKeyword) asType = true;
      if (n !== u.s && isTypeOnly(n)) asType = true;
      if (ts.isIdentifier(n)) see(n, asType);
      ts.forEachChild(n, (c) => walk(c, asType));
    };
    walk(u.s, isTypeOnly(u.s));
    return u.refs;
  };
  return { checker, units, home, refsOf };
}

/** Statements reached from the piece, grouped by module, in an order that runs. */
function collect(g, roots, withTypes) {
  const kept = new Set();
  const touched = new Set();
  const queue = [...roots];
  while (queue.length) {
    const u = queue.pop();
    if (kept.has(u) || (!withTypes && isTypeOnly(u.s))) continue;
    kept.add(u);
    if (!touched.has(u.file)) {
      touched.add(u.file);
      // A bare statement at the top of a module runs on import, so it comes along with the module.
      for (const s of u.file.statements) { const x = g.units.get(s); if (x && !x.names.length) queue.push(x); }
    }
    const r = g.refsOf(u);
    queue.push(...r.value, ...(withTypes ? r.type : []));
  }
  const files = [];
  const seen = new Set();
  const visit = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const u of kept) if (u.file === file) for (const v of g.refsOf(u).value) if (kept.has(v)) visit(v.file);
    files.push(file);
  };
  // The piece last; modules that only contribute types first.
  const main = roots[0].file;
  for (const f of touched) if (f !== main && ![...kept].some((u) => u.file === f && !isTypeOnly(u.s))) visit(f);
  visit(main);
  return { kept, files };
}

function checkNames(g, kept) {
  const owner = new Map();
  for (const u of kept) {
    for (const n of u.names) {
      const o = owner.get(n);
      if (o && o.file !== u.file) throw new BundleError(`name collision: "${n}" is declared at the top level of ${rel(o.file.fileName)} and ${rel(u.file.fileName)}; rename one (prefix it with the piece's id)`);
      owner.set(n, u);
    }
  }
  for (const u of kept) {
    for (const [n, id] of g.refsOf(u).globals) {
      const o = owner.get(n);
      if (o) fail(id, `uses the browser global "${n}", which ${rel(o.file.fileName)} would shadow in a single file; write window.${n}`);
    }
  }
}

/** Source text of the kept statements, with the comments that belong to them. */
function print(g, { kept, files }, toJs) {
  const parts = [];
  for (const file of files) {
    const text = file.text;
    let body = '';
    let last = -1;
    for (const s of file.statements) {
      const u = g.units.get(s);
      if (!u) continue;
      const comments = ts.getLeadingCommentRanges(text, s.pos) ?? [];
      if (!kept.has(u)) {
        // The comment that opens a module explains the module; keep it when only a type goes away.
        if (toJs && u.first && isTypeOnly(s) && comments.length && text.slice(comments[0].pos, comments[0].end).includes('\n')) { body += text.slice(comments[0].pos, comments[comments.length - 1].end) + '\n\n'; last = -1; }
        continue;
      }
      const from = comments[0]?.pos ?? s.getStart(file);
      const tail = ts.getTrailingCommentRanges(text, s.end)?.at(-1);
      const to = tail ? tail.end : s.end;
      const edits = [...g.refsOf(u).renames, ...(toJs ? erase(s, file) : [])];
      for (const m of s.modifiers ?? []) {
        if (m.kind === K.DefaultKeyword) fail(s, 'default exports are not allowed; export the piece by name');
        if (m.kind === K.ExportKeyword) edits.push([m.getStart(file), m.end + 1, '']);
      }
      // Renames that fall inside an erased type are gone with it.
      const wide = edits.filter((e) => e[1] - e[0] > 0);
      const live = edits.filter((e) => !wide.some((w) => w !== e && w[0] <= e[0] && w[1] >= e[1] && (w[1] - w[0] > e[1] - e[0])));
      const gap = last < 0 ? '' : /\n[ \t]*\n/.test(text.slice(prevEnd(file, s), from)) ? '\n\n' : '\n';
      body += gap + cutUp(text, from, to, live);
      last = to;
    }
    const name = rel(file.fileName).replace(/^src\//, '').replace(/\/index\.ts$/, '').replace(/\.ts$/, '');
    parts.push(`/* ${'='.repeat(Math.max(8, 92 - name.length))} ${name} */\n\n${body.trim()}`);
  }
  return parts.join('\n\n') + '\n';
}
function prevEnd(file, s) {
  const p = file.statements[file.statements.indexOf(s) - 1];
  return p ? ts.getTrailingCommentRanges(file.text, p.end)?.at(-1)?.end ?? p.end : -1;
}

/* ------------------------------------------------------------------ the words at the top */

/** Name and description from the showroom entry, when there is one. */
async function describe(id) {
  const path = join(ROOT, `showroom/src/entries/${id}.ts`);
  const out = {};
  if (!(await exists(path))) return out;
  const file = ts.createSourceFile(path, await readFile(path, 'utf8'), ts.ScriptTarget.ES2022, true);
  const walk = (n) => {
    if (ts.isPropertyAssignment(n) && ['name', 'latin', 'line'].includes(n.name.text) && ts.isStringLiteralLike(n.initializer)) out[n.name.text] ??= n.initializer.text;
    // Presets have names of their own; only the entry object itself counts.
    if (!ts.isArrayLiteralExpression(n)) ts.forEachChild(n, walk);
  };
  walk(file);
  return out;
}

const show = (v) => (typeof v === 'string' ? `'${v.replace(/\n/g, '\\n')}'` : Array.isArray(v) ? `[${v.map(show).join(', ')}]` : String(v));
const wide = (s) => [...s].reduce((n, c) => n + (c.codePointAt(0) > 0x2e7f ? 2 : 1), 0);
const fit = (s, n) => s + ' '.repeat(Math.max(2, n - wide(s)));
const COMMON = {
  speed: [1, '0.1–3', 'playback rate'], loop: [false, 'true | false', 'start again at the end'], rest: [0.6, '0–4 s', 'pause between loops'],
  exit: [false, 'true | false', 'play the exit instead of resting on the finished frame'],
  trigger: ["'visible'", 'visible | hover | click | manual', 'what starts it'], seed: [1, '1–99', 'same number, same motion'], quality: [0, '0–1', '0 = adapt to the device, 1 = always full'],
};
function range(p) {
  if (p.kind === 'num') return `${p.min}–${p.max}${p.unit ? ` ${p.unit}` : ''}`;
  if (p.kind === 'pick') return Object.keys(p.of).join(' | ');
  if (p.kind === 'flag') return 'true | false';
  if (p.kind === 'text') return p.max ? `text, up to ${p.max}` : 'text';
  if (p.kind === 'color') return p.clear ? "color or 'transparent'" : 'color';
  return { colors: 'list of colors', font: 'CSS font without a size' }[p.kind] ?? p.kind;
}
function header(id, about, def, js) {
  const rows = Object.entries(def.params).map(([k, p]) => [k, show(p.default), range(p), p.label + (p.hint ? `：${p.hint}` : '')]);
  const w0 = Math.max(...rows.map((r) => r[0].length), 7) + 2;
  const short = (s) => (wide(s) > 46 ? null : s);
  const line = (r) => (short(r[1]) ? ` *   ${fit(r[0], w0)}${fit(r[1], 24)}${fit(r[2], 26)}${r[3]}` : ` *   ${fit(r[0], w0)}${fit(r[2], 26)}${r[3]}\n *   ${' '.repeat(w0)}${r[1]}`).trimEnd();
  const first = rows.find((r) => /^'/.test(r[1]) && def.params[r[0]].kind === 'text') ?? rows[0];
  return `/**
 * ${[about.latin ?? id, about.name].filter(Boolean).join('  ')}${about.line ? `\n * ${about.line}` : ''}
 *
 * Overshoot, MIT licence. One file, no dependencies.
 *
 *   import { ${id} } from './${id}${js ? '.js' : ''}';
 *   const piece = ${id}('#stage', { ${first[0]}: ${first[1]} });   // a selector or an element
 *
 * piece.play() pause() replay() seek(seconds) set({ option: value }) on('end', fn) destroy()
 * piece.score lists every keyframe; pass { score: { tracks: { … } } } to retime it.
 * It fills its container. A container without a height gets ${+(1 / (def.ratio ?? 0.5625)).toFixed(3)}:1.
 *
 * Options
${rows.map(line).join('\n')}
 *
 * Options every piece has
${Object.entries(COMMON).map(([k, [d, r, w]]) => line([k, String(d), r, w])).join('\n')}
 */
`;
}

/* ------------------------------------------------------------------ run */

const sizes = (file, text) => ({ file, bytes: Buffer.byteLength(text), gzip: gzipSync(text, { level: 9 }).length, lines: text.split('\n').length - 1 });

/** The erased file must mean exactly what the typed one meant: compare with the compiler's own output. */
async function sameMeaning(typed, erased, label, jsx = false) {
  const tidy = async (code) => (await transform(code, { loader: 'js', target: 'es2022', legalComments: 'none', minifyWhitespace: true })).code
    .replace(/(?<=[{;}])[\w$]+;(?=[\w$]+[;=(]|constructor)/g, ''); // fields without a value: the compiler lists parameter properties too
  const compiled = ts.transpileModule(typed, { fileName: jsx ? 'x.tsx' : 'x.ts', compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, useDefineForClassFields: true, verbatimModuleSyntax: true } }).outputText;
  const [a, b] = [await tidy(compiled), await tidy(erased)];
  if (a === b) return;
  let i = 0;
  while (a[i] === b[i]) i++;
  throw new BundleError(`${label}: erasing types changed the program near\n  typed:  ${a.slice(Math.max(0, i - 60), i + 80)}\n  erased: ${b.slice(Math.max(0, i - 60), i + 80)}`);
}

export async function bundle(ids, { check = true, examples = true, out = OUT, log = console.log } = {}) {
  const all = (await readdir(join(ROOT, 'src/pieces'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
  const present = [];
  for (const id of all) if (await exists(join(ROOT, `src/pieces/${id}/index.ts`))) present.push(id);
  const want = ids?.length ? ids : present;
  await mkdir(out, { recursive: true });
  const errors = [];
  const manifestPath = join(out, 'manifest.json');
  const manifest = { pieces: {}, react: null };
  if (ids?.length && (await exists(manifestPath))) Object.assign(manifest, JSON.parse(await readFile(manifestPath, 'utf8')));

  const reactPath = join(ROOT, 'src/react/index.tsx');
  const program = ts.createProgram(
    [...want.map((id) => join(ROOT, `src/pieces/${id}/index.ts`)), reactPath],
    { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'], jsx: ts.JsxEmit.ReactJSX, strict: true, skipLibCheck: true, noEmit: true, types: [] },
  );
  const g = graph(program);

  for (const id of want) {
    try {
      const file = program.getSourceFile(join(ROOT, `src/pieces/${id}/index.ts`));
      if (!file) throw new BundleError(`src/pieces/${id}/index.ts does not exist`);
      const exported = file.statements.filter((s) => s.modifiers?.some((m) => m.kind === K.ExportKeyword)).map((s) => g.units.get(s));
      const re = file.statements.find((s) => ts.isExportDeclaration(s));
      if (re) fail(re, 'the piece must be exported where it is declared: export const … = define(…)');
      const values = exported.filter((u) => !isTypeOnly(u.s));
      if (values.length !== 1 || values[0].names.length !== 1) throw new BundleError(`${rel(file.fileName)}  must export exactly one value, the piece; found: ${values.flatMap((u) => u.names).join(', ') || 'nothing'}`);
      const name = values[0].names[0];
      if (name !== id) throw new BundleError(`${rel(file.fileName)}  exports "${name}", but the folder is "${id}"; they must match`);
      const roots = [values[0], ...exported.filter((u) => isTypeOnly(u.s))];

      const full = collect(g, roots, true);
      checkNames(g, full.kept);
      const lean = collect(g, [values[0]], false);

      const have = new Set([...full.kept].flatMap((u) => u.names));
      const nice = `${name[0].toUpperCase()}${name.slice(1)}Options`;
      const types = [...new Set([...roots.slice(1).flatMap((u) => u.names), ...['Piece', 'ScoreEdit', 'Key', 'Ease'].filter((n) => have.has(n))])];
      const tsBody = print(g, full, false);
      const jsBody = print(g, lean, true);
      const tsEnd = `\n${have.has(nice) ? '' : `export type ${nice} = NonNullable<Parameters<typeof ${name}>[1]>;\n`}export type { ${types.join(', ')} };\nexport { ${name} };\n`;
      const jsEnd = `\nexport { ${name} };\n`;

      // The same statements, erased by us and by esbuild, must be the same program.
      const leanTyped = print(g, lean, false);
      await sameMeaning(leanTyped, jsBody, `${id}.js`);

      // Loading it without a DOM proves it is complete, runs top to bottom, and is safe on a server.
      const mod = await import(`data:text/javascript;base64,${Buffer.from(jsBody + jsEnd).toString('base64')}`).catch((e) => {
        throw new BundleError(`${id}.js does not load on its own: ${e.message}`);
      });
      const { def } = mod[name];
      if (def?.id !== id) throw new BundleError(`src/pieces/${id}/index.ts  define({ id: '${def?.id}' }) does not match the folder "${id}"`);
      const about = await describe(id);
      const files = { ts: header(id, about, def, false) + '\n' + tsBody + tsEnd, js: header(id, about, def, true) + '\n' + jsBody + jsEnd };
      for (const [ext, text] of Object.entries(files)) await writeFile(join(out, `${id}.${ext}`), text);
      manifest.pieces[id] = { export: name, ...about, ts: sizes(`${id}.ts`, files.ts), js: sizes(`${id}.js`, files.js), core: lean.files.filter((f) => rel(f.fileName).startsWith('src/core/')).map((f) => basename(f.fileName, '.ts')) };
    } catch (e) {
      if (!(e instanceof BundleError)) throw e;
      errors.push(e.message);
      delete manifest.pieces[id];
      for (const ext of ['ts', 'js']) await rm(join(out, `${id}.${ext}`), { force: true }); // never leave a stale file behind a failure
    }
  }

  /* the React wrapper has one module and one import, react itself */
  if (await exists(reactPath)) {
    const file = program.getSourceFile(reactPath);
    const typed = file.text;
    const edits = [];
    for (const s of file.statements) {
      if (ts.isImportDeclaration(s)) {
        const names = s.importClause.namedBindings.elements;
        const keep = names.filter((e) => !e.isTypeOnly);
        edits.push([names.pos, names.end, ` ${keep.map((e) => e.getText(file)).join(', ')}`]);
      } else if (isTypeOnly(s)) {
        edits.push([s.getFullStart(), s.end, '']);
      } else edits.push(...erase(s, file));
    }
    const js = cutUp(typed, 0, typed.length, edits.map((e) => [e[0], e[1], e[2]]));
    await sameMeaning(typed, js, 'react.js', true);
    await writeFile(join(out, 'react.tsx'), typed);
    await writeFile(join(out, 'react.js'), js);
    manifest.react = { ts: sizes('react.tsx', typed), js: sizes('react.js', js) };
  }

  if (check) {
    const files = [...Object.keys(manifest.pieces).map((id) => `${id}.ts`), ...(manifest.react ? ['react.tsx'] : [])];
    const js = [...Object.keys(manifest.pieces).map((id) => `${id}.js`), ...(manifest.react ? ['react.js'] : [])];
    for (const f of js) {
      const code = await readFile(join(out, f), 'utf8');
      const parsed = ts.createSourceFile(f, code, ts.ScriptTarget.ES2022, false, ts.ScriptKind.JS);
      const bad = parsed.parseDiagnostics?.[0];
      if (bad) errors.push(`${f}  ${ts.flattenDiagnosticMessageText(bad.messageText, ' ')}`);
      if (f !== 'react.js' && parsed.statements.some((s) => ts.isImportDeclaration(s))) errors.push(`${f}  still has an import`);
    }
    // A stricter reader than most projects: unused declarations would show up here as well.
    const dir = await mkdtemp(join(tmpdir(), 'overshoot-'));
    const compilerOptions = {
      strict: true, noUnusedLocals: true, noImplicitReturns: true, noImplicitOverride: true, noFallthroughCasesInSwitch: true, isolatedModules: true, verbatimModuleSyntax: true,
      noEmit: true, skipLibCheck: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', jsx: 'react-jsx', lib: ['es2023', 'dom', 'dom.iterable'], typeRoots: [join(ROOT, 'node_modules/@types')], types: ['react'],
    };
    await writeFile(join(dir, 'tsconfig.json'), JSON.stringify({ compilerOptions, files: files.map((f) => join(out, f)) }));
    await promisify(execFile)(join(ROOT, 'node_modules/.bin/tsc'), ['-p', dir], { cwd: ROOT }).catch((e) => errors.push(`generated files do not type-check:\n${e.stdout || e.message}`));
    await rm(dir, { recursive: true, force: true });
  }

  await writeFile(manifestPath, JSON.stringify(manifest, null, 1) + '\n');
  for (const [id, m] of Object.entries(manifest.pieces)) log(`${id.padEnd(11)} ts ${String(m.ts.lines).padStart(5)} lines ${(m.ts.gzip / 1024).toFixed(1).padStart(5)} KB gz   js ${String(m.js.lines).padStart(5)} lines ${(m.js.gzip / 1024).toFixed(1).padStart(5)} KB gz   core: ${m.core.join(' ')}`);
  if (examples) await copyToExamples(out, errors);
  return { manifest, errors };
}

/** The examples use copies, exactly as someone else's project would. */
async function copyToExamples(out, errors) {
  for (const [dir, wanted] of [['examples/bare/overshoot', /from '\.\/overshoot\/([\w-]+)\.js'/g], ['examples/react/src/overshoot', /from '\.\/overshoot\/([\w-]+)'/g]]) {
    const host = join(ROOT, dirname(dir), dir.includes('bare') ? 'index.html' : 'App.tsx');
    if (!(await exists(host))) continue;
    const ext = dir.includes('bare') ? '.js' : '.ts';
    await mkdir(join(ROOT, dir), { recursive: true });
    for (const [, name] of (await readFile(host, 'utf8')).matchAll(wanted)) {
      const file = name + (name === 'react' && ext === '.ts' ? '.tsx' : ext);
      if (await exists(join(out, file))) await copyFile(join(out, file), join(ROOT, dir, file));
      else errors.push(`${rel(host)} wants ${file}, which was not generated`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const args = process.argv.slice(2);
  const { errors } = await bundle(args.filter((a) => !a.startsWith('--')), { check: !args.includes('--no-check') });
  if (errors.length) {
    console.error(`\n${errors.length} problem${errors.length > 1 ? 's' : ''}:\n${errors.map((e) => `  ✗ ${e}`).join('\n')}`);
    process.exit(1);
  }
}
