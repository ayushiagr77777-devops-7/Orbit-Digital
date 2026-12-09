// Bundles the server and the migrate CLI into single files for the container.
import { build } from 'esbuild';

await build({
  entryPoints: { server: 'src/server.ts', cli: 'src/cli.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // pg can use an optional native add-on. We do not, so leave it out of the bundle.
  external: ['pg-native'],
  // Some CommonJS dependencies call require(). Provide it inside the ESM bundle.
  banner: {
    js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);",
  },
});
console.log('built apps/fargate-api/dist');
