import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url));
export default defineConfig({
  root: at('.'), publicDir: at('../../../public'), plugins: [react()], cacheDir: at('./node_modules/.vite'),
  resolve: { dedupe: ['react', 'react-dom', 'three'], alias: [
    { find: '@sauda/contracts', replacement: at('../../../../../packages/contracts/src/index.ts') },
    { find: /^three$/, replacement: at('./node_modules/three/build/three.module.js') }, { find: /^three\/examples/, replacement: at('./node_modules/three/examples') },
    { find: /^react$/, replacement: at('./node_modules/react') }, { find: /^react\/jsx-(dev-)?runtime$/, replacement: at('./node_modules/react') + '/jsx-$1runtime.js' },
    { find: 'zod', replacement: at('../../../../../packages/contracts/node_modules/zod') } ] },
  server: { port: 4731, strictPort: true, hmr: false, fs: { allow: [at('../../../../..')] } }, build: { outDir: at('./dist'), target: 'es2022' },
});
