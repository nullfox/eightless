// P2-1 / P2-2: the migrations apply to an empty file and to a Prisma-created database, leave
// the Prisma tables' rows and schema untouched, and give a fresh file the same schema as Prisma.
import Database from 'better-sqlite3';
import { describe, expect, test } from 'vitest';
import { openTestDatabase, prismaBaselineFile, tempDbFile } from '../support/database.ts';

const PRISMA_TABLES = ['sleep_records', 'vitals', 'movement'];

type SchemaRow = { type: string; name: string; tbl_name: string; sql: string | null };

/** sqlite_master rows for the Prisma tables and their indexes. SQLite drops IF NOT EXISTS here. */
function prismaTableSchema(file: string): SchemaRow[] {
  const sqlite = new Database(file, { readonly: true });
  const placeholders = PRISMA_TABLES.map(() => '?').join(', ');
  const rows = sqlite
    .prepare<string[], SchemaRow>(
      `SELECT type, name, tbl_name, sql FROM sqlite_master WHERE tbl_name IN (${placeholders}) ORDER BY name`,
    )
    .all(...PRISMA_TABLES);
  sqlite.close();
  return rows;
}

/** Every row of the given tables plus _prisma_migrations, for before/after comparison. */
function contents(file: string): Record<string, unknown[]> {
  const sqlite = new Database(file, { readonly: true });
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

  test('create the rebuild tables', () => {
    const file = tempDbFile();
    migrateFile(file);
    const sqlite = new Database(file, { readonly: true });
    const tables = sqlite
      .prepare<[], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
      )
      .all()
      .map((row) => row.name);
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
