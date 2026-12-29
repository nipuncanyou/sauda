import react from '@vitejs/plugin-react';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';

const server = process.env.SAUDA_SERVER ?? 'http://localhost:3000';

/** SAUDA_FLAT=1 builds without the 3D table, to work on the flat one alone. */
const flat: Plugin = {
  name: 'flat-only', enforce: 'pre',
  transform: (code, id) => (id.endsWith('/render/tier.ts') ? code.replace('../table3d/index.{ts,tsx}', './none.ts') : null),
};

/** The server sends a .br or .gz that lies beside a file. Without them a phone would load the script at three times the size. */
let out = '';
const packed: Plugin = {
  name: 'packed', apply: 'build',
  configResolved: (c) => { out = c.build.outDir.startsWith('/') ? c.build.outDir : join(c.root, c.build.outDir); },
  closeBundle() {
    if (!existsSync(out)) return;
    for (const f of readdirSync(out, { recursive: true, encoding: 'utf8' })) {
      const file = join(out, f);
      if (!/\.(js|css|html|svg|json)$/.test(f) || statSync(file).size < 1024) continue;
      const raw = readFileSync(file);
      writeFileSync(`${file}.br`, brotliCompressSync(raw));
      writeFileSync(`${file}.gz`, gzipSync(raw));
    }
  },
};

export default defineConfig({
  plugins: [...(process.env.SAUDA_FLAT ? [flat] : []), react(), packed],
  server: {
    port: 5173,
    fs: { allow: [fileURLToPath(new URL('../..', import.meta.url))] },
    proxy: { '/api': server, '/socket.io': { target: server, ws: true } },
  },
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
});
