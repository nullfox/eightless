import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/db/connection.ts';

export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../drizzle');

export function tempDbFile(): string {
  return path.join(mkdtempSync(path.join(tmpdir(), 'eightless-db-')), 'free-sleep.db');
}

export function openTestDatabase(file = ':memory:') {
  return openDatabase({ file, migrationsFolder: MIGRATIONS_FOLDER });
}

/** A database file as the old server's `prisma migrate deploy` left it, with Python-written rows. */
export function prismaBaselineFile(): string {
  const file = tempDbFile();
  const sqlite = new DatabaseSync(file);
  sqlite.exec(
    readFileSync(path.resolve(import.meta.dirname, '../fixtures/prisma-baseline.sql'), 'utf8'),
  );
  sqlite.close();
  return file;
}

/** A database file as Drizzle 0.45 left it: migrations 0000-0006 applied, no `name` column. */
export function drizzle045File(): string {
  const file = tempDbFile();
  const sqlite = new DatabaseSync(file);
  sqlite.exec(
    readFileSync(path.resolve(import.meta.dirname, '../fixtures/drizzle-045-database.sql'), 'utf8'),
  );
  sqlite.close();
  return file;
}
