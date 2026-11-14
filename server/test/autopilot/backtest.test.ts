import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const SRC = path.resolve(import.meta.dirname, '../../src');
const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts'))
  .map((file) => ({ file, text: readFileSync(path.join(SRC, file), 'utf8') }));

// The server is bundled into one file, where `import.meta.main` is true for every module in it.
// A command line at the top level of an imported module would therefore run at server start
// (it did: the first Pod rehearsal crashed on replay.ts's usage message).
test('only the command-line entry point has a command line, and nothing imports it', () => {
  expect(
    sources.filter(({ text }) => text.includes('import.meta.main')).map(({ file }) => file),
  ).toEqual([path.join('autopilot', 'replay.ts')]);
  expect(
    sources.filter(({ text }) => /from '[^']*\/replay\.ts'/.test(text)).map(({ file }) => file),
  ).toEqual([]);
});
