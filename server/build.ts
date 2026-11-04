// Bundles the server into dist/server.mjs. Run with `node build.ts` (Node strips the types).
import { build } from 'esbuild';

// Modules left out of the bundle, installed on the Pod by `npm ci --omit=dev --workspace
// @free-sleep/server`. Keep this list equal to package.json `dependencies` (the native SQLite
// driver joins it in P2).
const external: string[] = [];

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
  banner: {
    js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
  },
  logLevel: 'info',
});
