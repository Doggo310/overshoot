import { cp, mkdir, readdir, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/** The web fonts are 121 static slices picked by unicode-range: they are copied, never bundled or inlined. */
const fonts: Plugin = {
  name: 'overshoot-fonts',
  apply: 'build',
  async closeBundle() {
    await mkdir(here('../dist/fonts'), { recursive: true });
    // Hosts guess wrong about .ts (they serve it as video), so the copyable sources travel as text.
    for (const f of await readdir(here('../dist/src-dist'))) await rename(here(`../dist/src-dist/${f}`), here(`../dist/src-dist/${f}.txt`));
    for (const f of await readdir(here('./fonts'))) {
      if (/\.(woff2|css)$/.test(f) || f === 'LICENSES') await cp(here(`./fonts/${f}`), here(`../dist/fonts/${f}`), { recursive: true });
    }
  },
};

export default defineConfig({
  root: here('.'),
  base: './',
  publicDir: here('./public'),
  plugins: [fonts],
  build: {
    outDir: here('../dist'),
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    modulePreload: { polyfill: false },
  },
});
