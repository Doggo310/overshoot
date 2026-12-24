#!/usr/bin/env node
// Contact sheets with showroom options: node tools/look.mjs <id> [render.mjs flags]
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { ROOT } from './lib.mjs';
const [id, ...rest] = process.argv.slice(2);
const i = rest.indexOf('--preset');
const preset = i >= 0 ? Number(rest.splice(i, 2)[1]) : 0;
const out = await build({ stdin: { contents: `import { entry } from './showroom/src/entries/${id}.ts'; console.log(JSON.stringify({ ...entry.options, ...entry.presets[${preset}]?.options }));`, resolveDir: ROOT, loader: 'ts' }, bundle: true, format: 'esm', write: false, platform: 'node' });
const opts = spawnSync('node', ['--input-type=module', '-'], { input: out.outputFiles[0].text, encoding: 'utf8' }).stdout.trim();
const r = spawnSync('node', [`${ROOT}/tools/render.mjs`, id, '--opts', opts, ...rest], { stdio: 'inherit' });
process.exit(r.status ?? 1);
