// Bundles each Lambda entry into one file. Smaller zips start faster (cold start).
import { cp } from 'node:fs/promises';
import { build } from 'esbuild';

await build({
  entryPoints: { http: 'src/http.ts', ws: 'src/ws.ts', jobs: 'src/jobs.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  minify: true,
  // The Lambda nodejs runtime already ships the AWS SDK v3, but pinning our own copy
  // keeps behaviour identical between local tests and production, so it is bundled.
  external: ['pg-native'],
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});
// The migrate function reads the SQL files at runtime.
await cp('../../packages/core/migrations', 'dist/migrations', { recursive: true });
console.log('built apps/lambda-api/dist');
