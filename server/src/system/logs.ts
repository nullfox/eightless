// The log viewer: lists *.log files in the log folders and returns the end of one, bounded.
import { open, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export type LogFile = { name: string; modifiedAt: number };

/** Newest first. Missing folders are skipped (/var/log may not exist on a dev machine). */
export async function listLogFiles(folders: readonly string[]): Promise<LogFile[]> {
  const files: (LogFile & { folder: string })[] = [];
  for (const folder of folders) {
    let names: string[];
    try {
      names = await readdir(folder);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue;
      throw error;
    }
    for (const name of names.filter((candidate) => candidate.endsWith('log'))) {
      const info = await stat(path.join(folder, name));
      if (info.isFile()) files.push({ folder, name, modifiedAt: Math.floor(info.mtimeMs / 1000) });
    }
  }
  return files
    .sort((first, second) => second.modifiedAt - first.modifiedAt)
    .map(({ name, modifiedAt }) => ({ name, modifiedAt }));
}

/**
 * The last `maxLines` lines of `name`, reading at most `maxBytes` from the end of the file. Only
 * plain file names inside the given folders are accepted.
 */
export async function readLogTail(
  folders: readonly string[],
  name: string,
  limits: { maxLines: number; maxBytes: number },
): Promise<{ text: string; truncated: boolean } | undefined> {
  if (name !== path.basename(name) || !name.endsWith('log')) return undefined;
  for (const folder of folders) {
    let handle;
    try {
      handle = await open(path.join(folder, name), 'r');
    } catch {
      continue;
    }
    try {
      const { size } = await handle.stat();
      const length = Math.min(size, limits.maxBytes);
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, size - length);
      let lines = buffer.toString('utf8').split('\n');
      // A partial first line from the byte cut is dropped.
      if (length < size) lines = lines.slice(1);
      const truncated = length < size || lines.length > limits.maxLines;
      return { text: lines.slice(-limits.maxLines).join('\n'), truncated };
    } finally {
      await handle.close();
    }
  }
  return undefined;
}
