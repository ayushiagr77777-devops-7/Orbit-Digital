import { createRequire } from 'node:module';
import { defineConfig } from 'vitest/config';

// graphql@16 ships a CommonJS build (index.js) and an ES module build (index.mjs).
// Vitest would load our source with one and externalised libraries with the other,
// and graphql refuses to mix them ("another module or realm"). Pin one copy.
const graphqlEntry = createRequire(import.meta.url).resolve('graphql');

export default defineConfig({
  resolve: { alias: [{ find: /^graphql$/, replacement: graphqlEntry }] },
  test: {
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 20_000,
    include: ['test/**/*.test.ts'],
  },
});
