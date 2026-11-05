// Bundles the server into dist/server.mjs. Run with `node build.ts` (Node strips the types).
import { build } from 'esbuild';

// Modules left out of the bundle, installed on the Pod by `npm ci --omit=dev --workspace
// @free-sleep/server`. Keep this list equal to package.json `dependencies`.
const external = ['better-sqlite3'];

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
  external,
  // Bundled CommonJS dependencies may call require(); give the ESM bundle one.
  // A unique local name: bundled modules may import createRequire themselves.
  banner: {
    js: "import { createRequire as createBundleRequire } from 'node:module'; const require = createBundleRequire(import.meta.url);",
  },
  logLevel: 'info',
});
