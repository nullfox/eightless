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
line: SQLite creates `sqlite_sequence` itself, and better-sqlite3's defensive mode rejects
`writable_schema`.
