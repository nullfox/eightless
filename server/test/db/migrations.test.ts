// P2-1 / P2-2: the migrations apply to an empty file and to a Prisma-created database, leave
// the Prisma tables' rows and schema untouched, and give a fresh file the same schema as Prisma.
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { readdirSync } from 'node:fs';
import {
  MIGRATIONS_FOLDER,
  drizzle045File,
  openTestDatabase,
  prismaBaselineFile,
  tempDbFile,
} from '../support/database.ts';

const PRISMA_TABLES = ['sleep_records', 'vitals', 'movement'];

type SchemaRow = { type: string; name: string; tbl_name: string; sql: string | null };

/** sqlite_master rows for the Prisma tables and their indexes. SQLite drops IF NOT EXISTS here. */
function prismaTableSchema(file: string): SchemaRow[] {
  const sqlite = new DatabaseSync(file, { readOnly: true });
  const placeholders = PRISMA_TABLES.map(() => '?').join(', ');
  const rows = sqlite
    .prepare(
      `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE tbl_name IN (${placeholders}) ORDER BY name`,
    )
    .all(...PRISMA_TABLES)
    .map((row) => ({
      type: String(row.type),
      name: String(row.name),
      tbl_name: String(row.tbl_name),
      sql: row.sql === null ? null : String(row.sql),
    }));
  sqlite.close();
  return rows;
}

/** Every row of the given tables plus _prisma_migrations, for before/after comparison. */
function contents(file: string): Record<string, unknown[]> {
  const sqlite = new DatabaseSync(file, { readOnly: true });
  const result = Object.fromEntries(
    [...PRISMA_TABLES, '_prisma_migrations'].map((table) => [
      table,
      sqlite.prepare(`SELECT * FROM "${table}" ORDER BY 1`).all(),
    ]),
  );
  sqlite.close();
  return result;
}

function migrateFile(file: string) {
  openTestDatabase(file).close();
}

describe('migrations', () => {
  test('apply to an empty file with the same Prisma-table schema Prisma creates', () => {
    const fresh = tempDbFile();
    migrateFile(fresh);
    expect(prismaTableSchema(fresh)).toEqual(prismaTableSchema(prismaBaselineFile()));
  });

  test('apply to a Prisma-created database without touching its rows or schema', () => {
    const file = prismaBaselineFile();
    const schemaBefore = prismaTableSchema(file);
    const rowsBefore = contents(file);
    expect(rowsBefore.sleep_records).toHaveLength(2);

    migrateFile(file);

    expect(prismaTableSchema(file)).toEqual(schemaBefore);
    expect(contents(file)).toEqual(rowsBefore);
  });

  test('are idempotent across restarts', () => {
    const file = prismaBaselineFile();
    migrateFile(file);
    const rowsAfterFirst = contents(file);
    migrateFile(file);
    expect(contents(file)).toEqual(rowsAfterFirst);
  });

  test('upgrade a database Drizzle 0.45 migrated without running its migrations again', () => {
    // A Pod installed before the move to Drizzle 1.0 has these rows; running a migration twice
    // would fail on its CREATE INDEX or ALTER TABLE statements.
    const file = drizzle045File();
    migrateFile(file);
    migrateFile(file);
    const sqlite = new DatabaseSync(file, { readOnly: true });
    const applied = sqlite
      .prepare('SELECT name FROM __drizzle_migrations ORDER BY created_at')
      .all()
      .map((row) => row.name);
    sqlite.close();
    expect(applied).toEqual(readdirSync(MIGRATIONS_FOLDER).sort());
  });

  test('create the rebuild tables', () => {
    const file = tempDbFile();
    migrateFile(file);
    const sqlite = new DatabaseSync(file, { readOnly: true });
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => String(row.name));
    sqlite.close();
    expect(tables).toEqual(
      expect.arrayContaining([
        'kv_meta',
        'settings',
        'side_settings',
        'schedule_days',
        'schedule_temperature_steps',
        'feature_flags',
      ]),
    );
  });
});
