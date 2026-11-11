// Bundles the server into dist/server.mjs. Run with `node build.ts` (Node strips the types).
import { build } from 'esbuild';

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  // Bundled CommonJS dependencies may call require(); give the ESM bundle one.
  // A unique local name: bundled modules may import createRequire themselves.
  banner: {
    js: "import { createRequire as createBundleRequire } from 'node:module'; const require = createBundleRequire(import.meta.url);",
  },
  logLevel: 'info',
});
