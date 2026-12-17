import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', 'migrate-cli': 'src/db/migrate-cli.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // The shared package ships TypeScript source, so bundle it; keep real dependencies external.
  noExternal: ['@utmos/shared'],
});
