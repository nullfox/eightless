import path from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

// The legacy schemas were written for Zod 3. Zod 4 still ships that API as `zod/v3`, so the
// legacy-equivalence test runs the old schemas on Zod 3 without installing the legacy packages.
const legacyZodV3: Plugin = {
  name: 'legacy-zod-v3',
  enforce: 'pre',
  async resolveId(source, importer) {
    if (source !== 'zod' || !importer?.includes(`${path.sep}legacy${path.sep}`)) return null;
    return this.resolve('zod/v3', import.meta.filename, { skipSelf: true });
  },
};

export default defineConfig({
  plugins: [legacyZodV3],
  test: { include: ['test/**/*.test.ts'] },
});
