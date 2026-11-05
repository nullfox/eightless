# Server

Node 24, Hono + tRPC, SQLite via Drizzle (better-sqlite3), bundled with esbuild to `dist/server.mjs`.
See [API.md](API.md) and [INTERNAL_API.md](INTERNAL_API.md).

## Layout (`src/`)

- `main.ts`: wiring only (the one place that picks the fake or the real Pod driver)
- `http/`: Hono app, auth (D8), Internal REST v1
- `trpc/`: routers
- `db/`: Drizzle schema, migrations runner, repositories, legacy LowDB import
- `driver/`: `PodDriver`, the Franken protocol and connection, `FakeDriver`, Pod-model adapters, the status monitor
- `device/`: away-mode policy, gestures, alarms, status composition
- `scheduling/`: pure planner, job ledger runner, DST-aware local time
- `autopilot/`: pure `decide()`, runner, baseline, morning brief, replay tool
- `python/`, `system/`, `metrics/`: Python jobs, health/logs/commands/version/wifi, presence

## Commands

```sh
npm run dev -w @free-sleep/server     # node --watch on the sources, ENV=local (FakeDriver)
npm test -w @free-sleep/server
npm run build -w @free-sleep/server   # writes dist/server.mjs (committed)
npx drizzle-kit generate --name <change>   # in server/: new migration from src/db/schema.ts
```

Migrations in `drizzle/` run at start. `0000_baseline.sql` is hand-edited (it must apply to databases
the old Prisma server created); never regenerate it.

## On the Pod

`fs-dev-server` stops the service and runs the server from source with auto-reload. Data lives in
`/persistent/free-sleep-data/`. `FRANKEN_RECORD_FILE=<path>` records raw dac.sock request/response pairs
(for test fixtures). `SENTRY_DSN` enables error reporting together with the Settings toggle.
