# Server

Node 24, Hono + tRPC, SQLite via Drizzle (node:sqlite), bundled with esbuild to `dist/server.mjs`.
See [API.md](API.md) and [INTERNAL_API.md](INTERNAL_API.md).

## Layout (`src/`)

- `main.ts`: wiring only (the one place that picks the fake or the real Pod driver)
- `http/`: Hono app, the optional API token check, Internal REST v1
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

Migrations in `drizzle/` (one folder per migration, Drizzle 1.0's layout) run at start. The baseline
(`20261105052721_baseline`) is hand-edited: it must apply to databases the old Prisma server created,
so never regenerate it. Pods installed before the move to Drizzle 1.0 have a 0.45-style migrations
table, which Drizzle 1.0 upgrades on start; `test/db/migrations.test.ts` covers that with a fixture.

`drizzle-kit generate` currently emits a migration that rebuilds nine tables although the schema is
unchanged: Drizzle 0.45, which wrote the existing migrations, put table-qualified columns in CHECK
constraints (`"autopilot_config"."side"`), and 1.0 does not. Before the next real schema change,
remove those rebuilds from the generated SQL, or first add a snapshot-only migration
(`drizzle-kit generate --custom`), and always read the generated SQL before committing it.

## Scheduling: old behavior kept on purpose

Measured by running the old node-schedule code, or read from it:

| Case | Old server | Now |
|---|---|---|
| 02:30 on the spring-forward night | did not fire that day | fires at 03:00 |
| 01:30 on the fall-back night | fired twice | fires once, at the first occurrence |
| Priming at 00:xx (the reboot is an hour before) | the reboot never fired | kept: no reboot, rather than a new one at 23:xx the night before |
| Clock gate | year ≥ 2025, gave up after 20 tries × 5 s | year ≥ 2025, checked every tick |

- The reboot is scheduled only when daily priming is on. Calibration runs at the priming hour whether
  or not priming is on (changed 2026-12-03, upstream free-sleep #82: with priming off it never ran). It
  is skipped while `holdCapBaseline` is set (Settings > Device), which keeps the last baseline until it
  is run by hand.
- Temperature steps run whenever the side is not away, with or without a power schedule.
- Sleep analysis also runs whenever the side is not away, at the night's power-off time, with or
  without a power schedule (changed 2026-12-04: a side with no power schedule never got sleep
  records). The app hides the off time while the schedule is off; the default is 09:00.
- The daily reboot is kept; upstream added it without naming a problem. `system_samples` records
  memory, load, disk, uptime and Franken reconnects every 10 minutes and before each reboot (kept
  90 days) so it can be judged: if nothing worsens with uptime, it can go.
- Fixed, not kept: moving tonight's alarm earlier used to ring at both the new and the scheduled
  time. The scheduled alarm is now skipped on the moved alarm's date.
- A moved alarm uses the alarm settings of the night it ends. If that night's alarm is off, it uses
  the next night in the week whose alarm is on; a night never set up would ring for 10 s.
- `alarm.duration` is in seconds. `alarmTemperature` is used only as Autopilot's pre-wake ceiling;
  the alarm itself does not set a temperature.
- Turning a side on sends 43200 s (12 h), as before, so a schedule longer than 12 hours may turn
  off early.
- The runner's cursor (`kv_meta.scheduler_not_before`) moves only on first start and when settings or
  schedules are saved, so saving never back-fires past events; `job_runs` is the ledger that prevents
  re-runs. After downtime, superseded state events resolve in time order.

## On the Pod

Observed on a Pod 4:
- Its left and right are as seen from the foot of the bed: the Pod's "left" is the right-hand side
  of someone lying in it.
- It reports a new target a moment after accepting it (the app keeps the picked value until then).
- After the first install, `frank` connected to the server's socket only after
  `systemctl restart frank`.

`fs-dev-server` stops the service and runs the server from source with auto-reload. Data lives in
`/persistent/free-sleep-data/`. `FRANKEN_RECORD_FILE=<path>` records raw dac.sock request/response pairs
(for test fixtures). `SENTRY_DSN` enables error reporting together with the Settings toggle.
