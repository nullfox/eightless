// The one owner of the SQLite connection. The repositories are synchronous because
// better-sqlite3 is (D3). Moving to an async driver changes this file, the repositories and their
// callers.
import Database from 'better-sqlite3';
import { type BetterSQLite3Database, drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.ts';

export type Db = BetterSQLite3Database<typeof schema>;

export type DbConnection = {
  db: Db;
  /** Flushes the WAL into the main file and closes. */
  close: () => void;
};

/** Opens `file` (`:memory:` for tests), sets the PRAGMAs Python also uses, and migrates. */
export function openDatabase(options: { file: string; migrationsFolder: string }): DbConnection {
  const sqlite = new Database(options.file);
  // Same settings as biometrics/db.py, so both writers wait for each other instead of failing.
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('busy_timeout = 5000');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('foreign_keys = ON');

  const db = drizzle({ client: sqlite, schema });
  migrate(db, { migrationsFolder: options.migrationsFolder });

  return {
    db,
    close: () => {
      sqlite.pragma('wal_checkpoint(TRUNCATE)');
      sqlite.close();
    },
  };
}
