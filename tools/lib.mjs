// Shared by the tools: a tiny static server, a browser with a two-slot queue, piece bundling.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, mkdir, rm, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

export const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.png': 'image/png' };

export async function serve(root, extra = {}) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    try {
      if (path in extra) {
        const [type, body] = extra[path];
        res.writeHead(200, { 'content-type': type }).end(typeof body === 'function' ? await body() : body);
        return;
      }
      const file = join(root, normalize(path === '/' ? '/index.html' : path));
      const body = await readFile(file).catch(() => readFile(join(root, 'public', normalize(path)))); // as Vite serves it
      res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** The machine is small and WebGL runs on the CPU here, so at most `SLOTS` browsers run at once. */
const SLOTS = Number(process.env.OS_SLOTS ?? 3);
async function slot() {
  await mkdir('/tmp/os-slots', { recursive: true });
  for (;;) {
    for (let i = 0; i < SLOTS; i++) {
      const dir = `/tmp/os-slots/${i}`;
      try {
        await mkdir(dir);
        const beat = setInterval(() => mkdir(`${dir}/x`).then(() => rm(`${dir}/x`, { recursive: true })).catch(() => {}), 5000);
        return async () => { clearInterval(beat); await rm(dir, { recursive: true, force: true }); };
      } catch {
        const s = await stat(dir).catch(() => null);
        if (s && Date.now() - s.mtimeMs > 30000) await rm(dir, { recursive: true, force: true });
      }
    }
    await new Promise((r) => setTimeout(r, 400 + Math.random() * 400));
  }
}

export async function browser() {
  const release = await slot();
  const executablePath = process.env.CHROME ?? '/tmp/chromium';
  const b = await chromium.launch({
    executablePath,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--font-render-hinting=none'],
  });
  const close = b.close.bind(b);
  b.close = async () => { await close().catch(() => {}); await release(); };
  return b;
}

export async function bundlePiece(id) {
  const out = await build({
    // With the showroom's own pictures, for pieces that ask for one by name.
    stdin: { contents: `${existsSync(`${ROOT}/showroom/src/scenes/index.ts`) ? "import './showroom/src/scenes';" : ''} import * as m from './src/pieces/${id}/index.ts'; window.make = Object.values(m).find((v) => typeof v === 'function' && v.def);`, resolveDir: ROOT, loader: 'ts' },
    bundle: true, format: 'iife', write: false, target: 'es2022', sourcemap: 'inline',
  });
  return out.outputFiles[0].text;
}
