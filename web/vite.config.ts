import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * `vite build --mode pages` builds the browser-only version for GitHub Pages. It runs the server's
 * own route modules in the browser and swaps their Node-only dependencies for the stand-ins in
 * src/local: storage (IndexedDB instead of Postgres), accounts, the AI runner, Express and node:crypto.
 */
function browserOnly(): Plugin {
  const serverSrc = here('../server/src/');
  const local = here('./src/local/');
  const swaps: Record<string, string> = {
    [path.join(serverSrc, 'repo.ts')]: path.join(local, 'repo.ts'),
    [path.join(serverSrc, 'auth.ts')]: path.join(local, 'auth.ts'),
    [path.join(serverSrc, 'ai.ts')]: path.join(local, 'ai.ts'),
    [here('./src/transport.ts')]: path.join(local, 'transport.ts'),
  };
  return {
    name: 'utmos-browser-only',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (source === 'express') return path.join(local, 'express.ts');
      if (source === 'node:crypto') return path.join(local, 'crypto.ts');
      if (!importer || !source.startsWith('.')) return null;
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
      return resolved && swaps[resolved.id] ? swaps[resolved.id] : null;
    },
    // GitHub Pages serves 404.html for unknown paths; serving the app there makes deep links and reloads work.
    closeBundle() {
      const dist = here('./dist-pages/');
      if (fs.existsSync(path.join(dist, 'index.html'))) fs.copyFileSync(path.join(dist, 'index.html'), path.join(dist, '404.html'));
    },
  };
}

export default defineConfig(({ mode }) => {
  const pages = mode === 'pages';
  return {
    base: pages ? (process.env.UTMOS_BASE ?? '/UTMOS/') : '/',
    plugins: [react(), ...(pages ? [browserOnly()] : [])],
    define: pages ? { 'process.env.UTMOS_AI_RUNS_PER_HOUR': 'undefined' } : {},
    resolve: {
      alias: { '@utmos/shared': here('../shared/src/index.ts') },
    },
    server: {
      port: 5173,
      proxy: { '/api': { target: `http://127.0.0.1:${process.env.PORT ?? 8787}`, changeOrigin: false } },
    },
    build: {
      outDir: pages ? 'dist-pages' : 'dist',
      emptyOutDir: true,
      sourcemap: !pages,
      chunkSizeWarningLimit: 1500,
    },
  };
});
