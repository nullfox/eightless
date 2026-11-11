# Test fixtures

## `prisma-baseline.sql`

A `sqlite3 .dump` of a database created by the legacy server's Prisma migrations, plus a few rows
in the formats `biometrics/db.py` writes. The migration tests load it to stand in for a Pod's
existing `free-sleep.db` until real snapshots exist (P0-7).

To regenerate:

```sh
cd server/legacy && npm ci --ignore-scripts
DATABASE_URL="file:/tmp/prisma/free-sleep.db" npx prisma migrate deploy
sqlite3 /tmp/prisma/free-sleep.db "INSERT INTO ..."   # see the INSERT lines in the current file
sqlite3 /tmp/prisma/free-sleep.db .dump > ../test/fixtures/prisma-baseline.sql
```

Then remove the dump's `PRAGMA writable_schema` lines and its `CREATE TABLE ... sqlite_sequence`
line: SQLite creates `sqlite_sequence` itself, and `writable_schema` is rejected in SQLite's
defensive mode.

## `drizzle-045-database.sql`

A `sqlite3 .dump` of a database migrated by Drizzle 0.45 (migrations up to `my_side`), whose
`__drizzle_migrations` table has no `name` column. The migration tests check that Drizzle 1.0
upgrades it without running a migration again, as on Pods installed before the move to 1.0.

To regenerate, from a checkout of `3f4025c` (the last commit on Drizzle 0.45):

```sh
cd server
node -e "import('./src/db/connection.ts').then(({ openDatabase }) =>
  openDatabase({ file: '/tmp/drizzle-045.db', migrationsFolder: './drizzle' }).close())"
sqlite3 /tmp/drizzle-045.db .dump > test/fixtures/drizzle-045-database.sql
```

Then put back the two comment lines at the top.

## `lowdb/*.json`

Synthetic `settingsDB.json`, `schedulesDB.json` and `servicesDB.json` in the old server's shapes
(complete documents, as the old server writes them back after merging its defaults on every
start). Replace or supplement with real Pod copies from P0-7 (kept out of git under
`fixtures/private/`).
