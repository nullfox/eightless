// The one owner of the SQLite connection. It uses Node's built-in node:sqlite, so the Pod needs no
// native module (the prebuilt better-sqlite3 binary needed a newer libstdc++ than a Pod 4 has).
// node:sqlite is synchronous, and so are the repositories.
import { DatabaseSync } from 'node:sqlite';
import { type NodeSQLiteRunResult, drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import type { SQLiteAsyncDatabase } from 'drizzle-orm/sqlite-core';

/**
 * The database or a transaction on it. A repository called inside a transaction must get the
 * transaction (`tx`): its own `transaction()` then nests as a savepoint, where one on the
 * database would issue a second BEGIN, which SQLite rejects.
 */
export type Db = SQLiteAsyncDatabase<'sync', NodeSQLiteRunResult>;

export type DbConnection = {
  db: Db;
  /** Flushes the WAL into the main file and closes. */
  close: () => void;
};

/** Opens `file` (`:memory:` for tests), sets the PRAGMAs Python also uses, and migrates. */
export function openDatabase(options: { file: string; migrationsFolder: string }): DbConnection {
  const sqlite = new DatabaseSync(options.file);
  // Same settings as biometrics/db.py, so both writers wait for each other instead of failing.
  sqlite.exec('PRAGMA journal_mode = WAL');
  sqlite.exec('PRAGMA busy_timeout = 5000');
  sqlite.exec('PRAGMA synchronous = NORMAL');
  sqlite.exec('PRAGMA foreign_keys = ON');

  const db = drizzle({ client: sqlite });
  migrate(db, { migrationsFolder: options.migrationsFolder });

  return {
    db,
    close: () => {
      sqlite.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      sqlite.close();
    },
  };
}
