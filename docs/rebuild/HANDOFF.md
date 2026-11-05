# eightless (Free Sleep rebuild): Handoff Plan

Audience: an engineer or coding agent who has this repo and nothing else.
Status: plan only. No code has been written for it.
Plan written: 2026-10-30. Package versions below came from `npm view` on that date. Re-check them in P0.

Notation used throughout:
- **Observed** means someone read the code or ran the command while writing this plan.
- **Verify** means it was not checked and you must check it before relying on it.
- Task IDs look like `P3-4`. Every task has an acceptance line. A task is not done until that line is true.

---

## 0. Scope in one page

Rebuild the Free Sleep stack so it is easier to build on, less brittle, and gains an Autopilot feature.

**In scope**

| # | Change |
|---|---|
| 1 | Replace the REST API with **tRPC** and a single shared Zod schema package (replaces the "WARNING: keep in sync" copies in `app/src/api/*Schema.ts` and `server/src/db/*Schema.ts`). |
| 2 | Replace LowDB JSON files with **SQLite**. One store, one backup path, transactional writes. |
| 3 | Replace **Prisma with Drizzle**. |
| 4 | Put the hardware behind a typed **`PodDriver`** interface with a real Franken implementation and a fake. |
| 5 | Replace the cancel-everything-and-recreate node-schedule setup with a **planner plus durable event ledger**. |
| 6 | Replace the append-only `iptables` script with an **idempotent, atomically loaded ruleset**. |
| 7 | Optional token auth for writes. Validated JSON for metrics. A single `/health` roll-up. Real test fixtures. Pod-variant adapters at the edge. |
| 8 | Replace **React + MUI** with **React 19 + Tailwind 4**. |
| 9 | Build **Autopilot, Tier 1**: a deterministic, bounded, logged controller. |
| 10 | Harden (but do not rewrite) the Node-to-Python seam. |

**Out of scope (do not start these)**
- Rewriting `biometrics/` signal processing in TypeScript. It stays Python. The owner said it can remain a black box. Small, listed patches to it are allowed (section 5, P6).
- Versioned release tarballs and signed updates. The Pod will still download the repo as a zip from GitHub, as it does today. This is a known weakness. See risk R9.
- Autopilot Tier 2 (learned model) and Tier 3 (LLM). Tier 1 only. Leave the hook described in section 6.8.
- Any change to Pod firmware, partitions or the root-access procedure in `INSTALLATION.md`.
- A live movement signal from Python for Autopilot (decided: not now).
- A public demo site (the old `build:demo` and MSW mocks are deleted).
- Third-party REST/OpenAPI documentation for the tRPC API.
- Autopilot event tags and sex/age inputs (decided: no).

---

## 1. Ground rules for the implementing agent

These come from the owner's standing instructions. They apply to every change.

**Process**
- Work on a long-lived branch named `rebuild`. Each task is one PR into it. Keep CI green on every PR.
- Do not commit or push anything unless asked. Do not add `Co-Authored-By` lines or any AI/Claude attribution to commits, PR text or code comments.
- Before proposing a fix to a bug, show the evidence that it happens (a log, a failing test, a measured rate). A mechanism you can read in code is not proof it occurs.
- After you add a guard, break it on purpose and confirm the specific test fails. Record that you did this in the PR.
- Surgical changes. Do not reformat or refactor files you are not replacing. Mention unrelated dead code in the PR instead of deleting it. Because most of this is a rewrite, "files you are replacing" is the whole of `server/src` and `app/src`, but `biometrics/` is not.

**Code**
- KISS and YAGNI. Do not write flags, options or abstractions for callers that do not exist today. Wait for a third real use before extracting a helper.
- TypeScript: no `any`, no `as` to silence the compiler, no `!`. Narrow with checks, use `satisfies`, use `unknown` for uninspected data.
- Validate at the boundary (HTTP bodies, env, socket responses, stored JSON, Python output) with Zod. Trust the types inside.
- Let errors throw. Catch only where you can recover or translate the error. Never log-and-continue, return a default, or clamp bad input. Idempotent deletes are fine.
- Handle every promise. Await it, or `void` it with its own `.catch`.
- Model state as discriminated unions, not groups of booleans.
- Money does not appear here. Temperatures are integer °F in the API and integer hardware levels in the driver. Never do float math on them.
- React: derive values during render. `useEffect` only for talking to things outside React.
- Complicated functions get a short comment saying what they do. No variable names of two characters or fewer. Put new files where a maintainer would look for them.
- If two modules must change in lockstep, the knowledge has leaked. Move it to one owner.

**Safety rule for this domain**
This software heats and cools a bed someone sleeps on and controls a firewall on a device they cannot easily reach. Anything that changes temperature must have hard bounds. Anything that changes firewall rules must have a revert path. Section 5, P9, spells out the revert path.

---

## 2. What exists today (observed)

### 2.1 Runtime layout. These paths must not change

The Pod is an aarch64 Yocto Linux box. Observed from `scripts/install.sh`:

| Item | Value |
|---|---|
| Code | `/home/dac/free-sleep/{app,server,biometrics,scripts}` (replaced wholesale on every update) |
| Persistent data | `/persistent/free-sleep-data/` (`free-sleep.db`, `lowdb/*.json`, `logs/`, `dac_sock_path.txt`, baseline files) |
| Node | 24.11.0 via Volta, user `dac` |
| Python venv | `/home/dac/venv` (numpy, scipy, pandas, cbor2, watchdog, sentry-sdk, nats-py) |
| Services | `free-sleep` (runs `npm run start` in `server/`), `free-sleep-stream` (Python streamer), `free-sleep-update` (oneshot, root) |
| Hardware | Unix socket `dac.sock`, path found by grepping `/opt/eight/bin/frank.sh` |
| sudoers (passwordless for `dac`) | `/sbin/reboot`, `systemctl start free-sleep-update.service --no-block`, `/bin/sh /home/dac/free-sleep/scripts/enable_biometrics.sh` |
| Update guard | copies of `update_service.sh` and `sqlite_maintenance.py` in `/persistent/free-sleep-maintenance/` |
| Shell shortcuts | `fs-debug`, `fs-restart`, `fs-reset-db`, `fs-reset`, `fs-update`, `fs-dev-server` (from `scripts/add_shortcuts.sh`) |
| Updates | `update.sh` moves the live dir to `free-sleep-backup`, runs `curl .../install.sh | bash`, restores the backup if that fails |

**Rule:** keep the top-level directories `app/`, `server/`, `biometrics/`, `scripts/` and every script path above. Existing Pods run the *old* `update.sh` first, which fetches the *new* `install.sh` from `main`. The new installer therefore has to work with the old layout and old sudoers entries.

### 2.2 Coupling between Node, Python and scripts. This is the contract you must preserve or replace deliberately

Observed by grep:

| Caller | What it does | Where |
|---|---|---|
| Python | Reads `/persistent/free-sleep-data/lowdb/settingsDB.json` for `id` (used as the Sentry `user_id`) | `biometrics/get_logger.py` (`_load_sentry_tags`) |
| Python | Reads `lowdb/servicesDB.json` | `biometrics/service_health.py` |
| Python | Reads `/home/dac/free-sleep/server/src/serverInfo.json` (version, branch) | `biometrics/get_logger.py` |
| Python | `GET http://127.0.0.1:3000/api/deviceStatus` (uses `hubVersion`, `coverVersion`) | `get_logger.py` |
| Python | `GET /api/services` (uses `sentryLogging.enabled`; enables Sentry if the call fails) | `get_logger.py` |
| Python | `POST /api/services` to report its own health | `service_health.py` |
| Python | `POST /api/metrics/presence` with `{left?:{present}, right?:{present}}` | `stream/biometric_processor.py` |
| Python | Writes `vitals`, `sleep_records`, `movement` directly into `free-sleep.db` with raw `sqlite3` (WAL, `busy_timeout=5000`) | `biometrics/db.py` |
| Python | Writes a debug CSV to `/home/dac/free-sleep/server/free-sleep-data/movement.csv` | `sleep_detection/sleep_detector.py:279` |
| Node | Spawns Python via `exec` with a string command built from args | `server/src/jobs/executePython.ts` |
| Shell | `POST /api/services` to mark installation healthy/failed | `scripts/enable_biometrics.sh` |
| Shell | `GET /api/deviceStatus`, `GET /api/serverStatus` | `scripts/debug.sh` |
| Shell | `npm run migrate deploy` (Prisma) | `scripts/install.sh:187`, `scripts/reset_db.sh:20` |

Python never runs table-creating SQL (no `CREATE TABLE` in `biometrics/`). The server owns the schema. Keep it that way.

### 2.3 Facts that shape the design

1. **Movement is not a live signal.** `movement` rows are produced by `detect_movement` inside `analyze_sleep.py`, which Node runs after power-off (and on manual trigger). It is a 2-minute max of the absolute change in the capacitance sensors. Live inputs available during the night are **presence** (Python POSTs it; stored in server memory only) and **vitals** (`BiometricProcessor` calls `insert_vitals` live, in 5-minute buckets). Autopilot design depends on this. See section 6.
2. **Presence history is not stored.** It lives in a module-level object in `routes/metrics/presence.ts` and resets on restart.
3. **Schedule timing quirk.** In `jobs/scheduleTiming.ts`, a temperature step or power-off whose time is *earlier* than the day's power-on time belongs to the *next calendar day*. This is the "overnight" rule and `tests/scheduling.test.mjs` covers it. A commit removed the old 12-hour limit; any duration under 24 h is valid.
4. **On/off duration.** `updateDeviceStatus` turns a side on by sending a duration of `43200` seconds (12 h). That may silently cap a schedule longer than 12 h. **Verify** on hardware (P0-6).
5. **Away mode quirk.** If either side is in away mode, `updateSide` sends commands to **both** sides (`controlBothSides`). Preserve this. Schedulers skip a side that is in away mode.
6. **Temperature scale.** Hardware level is an integer from -100 to 100. Level 0 is 82.5 °F, -100 is 55 °F, +100 is 110 °F. Conversion lives in `loadDeviceStatus.ts` (`calculateTempInF`, rounds, treats 0 as 83) and `updateDeviceStatus.ts` (`calculateLevelFromF`). One level is about 0.275 °F, so °F to level to °F does not always round-trip. Test it.
7. **Presence and alarm state in memory.** `memoryDB.ts` keeps `isAlarmVibrating` and `analyzeSleep.lastRan` in an in-memory LowDB. It exists to avoid writing the watched JSON folder (any write there cancels all jobs).
8. **Job-trigger coupling.** `jobScheduler.ts` watches `lowdb/` with chokidar; any change except `servicesDB.json` rebuilds every job. The clock gate (`isSystemDateValid`, rejects year 2010) delays scheduling until NTP sets the date. Preserve the gate.
9. **Daily jobs derived from the prime time.** Reboot runs at (prime hour − 1):minute. Calibration runs at prime hour :00 (left) and :30 (right). Analysis runs at each day's power-off time, over the window [now − 12 h, now + 1 h], with a 10-minute duplicate guard. All of these are skipped when biometrics is disabled (analysis, calibration) or when the setting is off (reboot).
10. **Hard-coded upstream references.** Observed:
    - `server/src/instrument.ts:13` and `app/src/sentry.tsx:34` contain Sentry DSNs for the upstream project.
    - `app/src/api/serverInfo.ts:19` fetches `raw.githubusercontent.com/throwaway31265/free-sleep/main/server/src/serverInfo.json` to check for updates.
    - `scripts/install.sh:7` and `scripts/update.sh:60` fetch from `throwaway31265/free-sleep`.
    - `app/src/pages/SettingsPage/Donate.tsx` links to a PayPal account; `DiscordLink.tsx` links to the upstream Discord.
    - `git remote -v` shows `origin` is `git@github.com:throwaway31265/free-sleep.git`. Treat the working copy as a clone of upstream, not yet a fork.
11. **`CONTRIBUTING.md`** says the maintainer rejects UI rewrites, tooling changes (Volta, npm, TypeScript, Prettier/ESLint config) and architecture changes without prior approval, and says forking is the intended path. This plan is a fork-level rewrite. Do not expect it to merge upstream.
12. **Committed build output.** `server/dist/` (130 files) and the built UI in `server/public/` are tracked in git because the Pod has no build step. CI fails if the working tree is dirty after the build.

---

## 3. Target architecture

### 3.1 Shape

```
 Browser (React 19 + Tailwind 4)
        │  tRPC over HTTP (queries/mutations) + SSE (live status)
        ▼
 ┌────────────────────────── Node 24 process: "free-sleep" ──────────────────────────┐
 │ Hono app                                                                          │
 │   /trpc/*          tRPC router (public to LAN; writes can require a token)        │
 │   /api/...         "Internal REST v1": tiny, frozen, for Python + shell scripts   │
 │   /*               built SPA (static files)                                       │
 │                                                                                   │
 │ Domain modules (pure where possible)                                              │
 │   scheduling/  planner (pure) + ledger runner     autopilot/  decide() (pure) + runner
 │   settings/ schedules/ metrics/ health/                                           │
 │                                                                                   │
 │ PodDriver (interface)  ── FrankenDriver (dac.sock)  /  FakeDriver (dev + tests)   │
 │ Db (Drizzle + better-sqlite3 or node:sqlite, see D3)                              │
 │ PythonJobs (execFile, single-flight, timeouts)                                    │
 └───────────────▲───────────────────────────────────────────────────┬───────────────┘
                 │ HTTP loopback (presence, health, context)         │ execFile
                 │ SQLite (vitals, movement, sleep_records)          ▼
        free-sleep-stream (Python)                       analyze_sleep.py / calibrate_*.py
```

### 3.2 Repository layout

Keep the four top-level directories. Add `shared/`. Use npm workspaces at the root.

```
package.json            # workspaces: ["shared", "server", "app"]; scripts: lint, typecheck, test, build
package-lock.json
tsconfig.base.json
eslint.config.js        # one flat config, per-package overrides
prettier.config.js
.editorconfig
.nvmrc                  # 24
shared/                 # @free-sleep/shared  (zod schemas, types, constants, pure helpers)
server/                 # @free-sleep/server
  src/
    main.ts             # wiring only
    http/               # hono app, trpc context, auth, internal REST
    trpc/               # routers: device, settings, schedules, alarm, metrics, jobs, services, system, autopilot
    db/                 # drizzle schema, migrations runner, repositories, legacy import
    driver/             # PodDriver, franken/, fake/, adapters/
    scheduling/         # planner, ledger, runner, clock gate
    autopilot/          # decide(), config, runner, decision log
    python/             # execFile wrapper, job definitions
    system/             # health, logs, reboot, update, wifi
    config.ts
  drizzle/              # generated SQL migrations (committed)
  test/fixtures/        # captured Franken responses, DB snapshots
app/                    # @free-sleep/app  (Vite + React + Tailwind)
biometrics/             # unchanged except P6 patches
scripts/                # shell + python; P9 changes
tests/                  # cross-package tests (kept location)
docs/rebuild/HANDOFF.md # this file
```

### 3.3 Stack and versions

Versions were the latest published on 2026-10-30 (`npm view <pkg> version`). **Verify** peer-dependency compatibility in P0-1 and pin exact versions after it passes.

| Area | Choice | Latest seen | Notes |
|---|---|---|---|
| Language | TypeScript | 7.0.2 + 6.0.x | **Settled in P0-1:** `typescript-eslint` cannot load TS 7.0. `tsc` is TS 7 (`@typescript/native` = `npm:typescript@7`); the `typescript` package name is TS 6 (`npm:@typescript/typescript6`) for ESLint. Revisit when typescript-eslint supports TS 7.1. |
| Runtime | Node | 24 (`.nvmrc`, Volta pins 24.11.0) | Use `node --env-file` instead of `dotenv-cli`. |
| HTTP | Hono + `@hono/node-server` | hono 4.13.14 | See D1. |
| API | tRPC | 11.22.1 (`@trpc/server`, `client`, `tanstack-react-query`) | Use the TanStack React Query integration, not the legacy `@trpc/react-query`. Live status via SSE subscriptions. |
| Validation | Zod | 4.6.7 | Repo is on 3.25 today. Zod 4 changes some APIs (error shape, `z.record`, `.strict()`). Migrate the shared schemas once, in P1. |
| DB | SQLite + Drizzle ORM / Drizzle Kit | 0.45.4 / 0.31.11 | See D3 for the driver. |
| Time | Luxon | 3.7.2 | Replaces `moment-timezone` on the server. Planner handles DST. |
| Scheduling | none (own planner) | n/a | Removes `node-schedule`. No third-party cron library. |
| Logging | pino | 10.4.0 | Plus size-based file rotation. Keep logs under `/persistent/free-sleep-data/logs/` and keep the `/logs` tail feature. |
| Errors | `@sentry/node` / `@sentry/react` | 11.10.0 | Must be opt-in and DSN from env. See P1-9. |
| Build (server) | esbuild | 0.28.2 | **Settled in P1-7.** `server/build.ts` bundles to `server/dist/server.mjs` with source maps, `@free-sleep/shared` inlined; deterministic output. Externals list in `build.ts` = package.json `dependencies`. |
| Unit tests | Vitest | 5.0.5 | Replaces `node --test` for new tests; port `tests/scheduling.test.mjs`. |
| E2E | Playwright | 1.64.1 | Runs the real app against the server with `FakeDriver` and an in-memory DB. |
| Frontend | React | 19.3.1 | |
| Bundler | Vite + `@vitejs/plugin-react` | 8.3.5 / 6.1.2 | |
| CSS | Tailwind CSS + `@tailwindcss/vite` | 4.3.3 | CSS-first config, design tokens as CSS variables. |
| Components | own components on Radix primitives | n/a | **Changed 2026-11-05 by the owner: no shadcn/ui.** `app/src/components/ui/` holds our own Tailwind components; Radix (`radix-ui`) only for dialog, alert dialog, select, tabs, switch, slider, toggle group, accordion; `lucide-react` icons, `tailwind-merge` for class overrides, `sonner` for toasts. |
| Routing | `react-router` | 8.5.1 | Existing app uses `react-router-dom` 7. Use the current `react-router` package. |
| Server state | `@tanstack/react-query` | 5.105.0 | Via the tRPC integration. |
| Client-only state | Zustand | 5.0.16 | Only for transient UI state (selected side, schedule editor draft). |
| Charts | Recharts (or visx) | verify | Replaces `@mui/x-charts` + d3. Pick one in P7-3 after a phone-performance check. |
| Lint | ESLint + typescript-eslint | 10.14.0 / 8.72.1 | Flat config, type-checked strict presets. |
| Format | Prettier + `prettier-plugin-tailwindcss` | 3.9.10 | The repo has no Prettier config today (**verify** with `ls -a`). |
| Dev TS runner | none: Node 24 type stripping | n/a | **Settled in P1-8.** `node --watch src/main.ts` runs the sources directly (`erasableSyntaxOnly` keeps them strippable); `tsx` is not needed. |

**Compiler and lint settings (all packages)**
`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`, `isolatedModules`, `erasableSyntaxOnly`. ESLint: `strictTypeChecked` + `stylisticTypeChecked`, plus `no-explicit-any`, `no-non-null-assertion`, `no-floating-promises`, `no-misused-promises`, `consistent-type-imports`, `switch-exhaustiveness-check`, `no-restricted-imports` (block `moment`, `lodash`, `axios`, `@mui/*`). App adds `react-hooks`, `jsx-a11y`.

### 3.4 Decisions made, with defaults. Change only with a reason in the PR

| ID | Decision | Default | Why / fallback |
|---|---|---|---|
| D1 | HTTP framework | **Hono** | Small, typed, serves static files, runs the tRPC fetch adapter (needed for SSE subscriptions), and `app.request()` makes route tests trivial. Fallback: Express 5 with the tRPC Express adapter. |
| D2 | One database | **SQLite file `free-sleep.db`** holds everything | Python already uses it; one backup, one migration story. |
| D3 | SQLite driver | **`better-sqlite3`** if P0-3 shows a prebuilt aarch64 binary installs cleanly on a Pod; otherwise **`node:sqlite` through Drizzle's `sqlite-proxy` adapter** (no native dependency) | Node 24 ships `node:sqlite` (**verify** its stability level and that `sqlite-proxy` works with it). Both must set the same PRAGMAs as Python: `journal_mode=WAL`, `busy_timeout=5000`, `synchronous=NORMAL`, `foreign_keys=ON`. |
| D4 | Schema owner | **Node** | Migrations run at server start. Python only inserts. |
| D5 | Monorepo | npm workspaces, one root lockfile | **Settled in P1-7:** libraries bundled into `server.mjs` are server `devDependencies`; modules kept external (the native SQLite driver) are `dependencies`. The Pod runs `npm ci --omit=dev --workspace @free-sleep/server` from the repo root, so no `dist/package.json` is needed. **Verify** that command in a clean clone once the first external dependency lands (P2), and update `install.sh` lockfile hashing in P9-3. |
| D6 | Server output | Bundle + commit `server/dist` and `server/public` as today | No build on the Pod. CI check stays: dirty tree after build fails the job. |
| D7 | Scheduling model | **Edge-triggered planner with a durable ledger and a catch-up window.** Not a level-triggered "enforce desired state" loop | A level-triggered loop would fight a person who turns the bed off by hand mid-schedule. Today's behavior (manual change holds until the next scheduled event) is correct. |
| D8 | Auth | Optional bearer token, off by default, loopback always exempt | Zero-friction on a trusted LAN; protects `rawCommand` and writes when turned on. |
| D9 | Python contract | Keep a small, frozen "Internal REST v1" on `/api/*`, plus one new `GET /api/internal/context` | tRPC's wire format is not a stable contract for a second language. |
| D10 | Fork identity | Project name **eightless**; replace upstream URLs and Sentry DSNs (P0-8) | Otherwise your Pods report to the upstream project and update from it. |

---

## 4. Compatibility, migration and rollback rules

These are hard rules. Several tasks depend on them.

1. **Additive database changes only in this release.** Do not drop or alter `sleep_records`, `vitals`, `movement` or Prisma's `_prisma_migrations`. New tables only. This is what makes rolling back to the old code safe.
2. **The baseline Drizzle migration uses `CREATE TABLE IF NOT EXISTS` (and `CREATE INDEX IF NOT EXISTS`)** for the three existing tables, so it applies cleanly to both a fresh database and a Prisma-created one. Hand-edit the generated SQL to guarantee that. Leave `_prisma_migrations` alone.
3. **Legacy JSON import copies, it does not move.** On first boot, if `lowdb/settingsDB.json` or `lowdb/schedulesDB.json` exists and the SQLite tables are empty, validate with the *legacy* Zod schemas (kept in `server/src/db/legacy/`), insert in one transaction, and write `kv_meta('legacy_import_at')`. Never delete or rename the JSON files in this release. A rollback to the old code then finds them. Changes made after the import are lost on rollback. Document that.
4. **Import failure is loud, not silent.** If validation or insertion fails: the web server still starts, `health` reports `database: failed` with the reason, the scheduler does not run, and the UI shows a blocking banner with the failing field path. Do not substitute defaults for data that existed. A brand-new install with no JSON file gets defaults.
5. **Migrations run at server start** (`migrate()` from the Drizzle migrator, with the SQL folder shipped inside `server/dist/`). `install.sh` no longer calls `npm run migrate`. It takes the existing pre-migration backup (`sqlite_maintenance.py backup ... --checkpoint`, already present), starts the service, and polls `/api/health` for up to 90 seconds. If the server never reports healthy, `install.sh` exits non-zero so `update.sh` restores the backup directory.
6. **Old `update.sh` on existing Pods is the first thing that runs.** It fetches the new `install.sh`. Test this exact path (P10-2).
7. **Paths in section 2.1 stay.** `enable_biometrics.sh` keeps its path (it is in sudoers). The `free-sleep` unit keeps `WorkingDirectory=/home/dac/free-sleep/server` and `ExecStart=.../npm run start`. `package.json` `start` can change what it runs.
8. **`server/free-sleep-data/` must keep existing** on the Pod until the Python debug CSV write is removed (P6-3), or `detect_movement` will throw on `to_csv`.

---

## 5. Punch list

Dependencies: P0 → P1 → {P2, P3} → P4 → P5 → {P7, P8}. P6 and P9 can start after P0. P10 last.
Every phase ends with the phase gate. Do not start a dependent phase until the gate passes.

### P0. Spikes and ground truth (blocks everything)

Goal: find out what the plan assumed but did not check. These are short, throwaway experiments. Write findings into `docs/rebuild/P0-findings.md` and update the decisions table.

- [ ] **P0-1 Toolchain compatibility.** In a scratch directory install TS 7.0.2, ESLint 10.14, typescript-eslint 8.72.1, Prettier 3.9, Vitest 5, Vite 8, Tailwind 4.3, `@trpc/*` 11.22, Zod 4.6, Drizzle 0.45. Run a type-checked lint on a trivial TS file with `parserOptions.projectService`. *Accept:* either everything works on TS 7, or the doc names the TS version `typescript-eslint` needs and the plan to run both.
- [ ] **P0-2 Pod access and inventory.** On a real Pod (record which model: 3 / 4 / 5): `uname -m`, `ldd --version`, `node -v`, `python3 --version`, `df -h /persistent`, `which nft iptables ip6tables iptables-restore ip6tables-restore`, `systemctl list-units | grep -i free`, `ls /persistent/*.RAW | head`, whether a NATS server is on 4222. *Accept:* the findings file has the output.
- [ ] **P0-3 SQLite driver spike.** On that Pod, `npm install better-sqlite3` as the `dac` user (with internet unblocked, as `update.sh` does). Open the production-shaped DB with WAL, run an insert while the Python streamer also writes. Repeat with `node:sqlite` via Drizzle `sqlite-proxy`. *Accept:* D3 is settled with evidence (install log, one concurrent-write test with no `SQLITE_BUSY` after the PRAGMAs).
- [ ] **P0-4 Firewall capability.** Determine whether `nft` exists and whether the kernel has nf_tables. If not, plan P9 around `iptables-restore` with a dedicated chain. *Accept:* decision D11 recorded.
- [ ] **P0-5 Capture real Franken fixtures.** Add a temporary debug flag to the *current* server that writes the raw `DEVICE_STATUS` response (and the `HELLO` response) to a file. Capture: powered off, powered on, priming, alarm vibrating, water low, and each gesture if you can trigger it. Scrub serial numbers or labels (`sensorLabel`). Store under `server/test/fixtures/franken/<hub-model>/`. If only one Pod model is available, say which models have no fixtures. *Accept:* at least one fixture per observed state; the findings file lists missing models.
- [ ] **P0-6 Duration cap check.** On hardware, schedule a power-on longer than 12 hours (or set the device on and wait) and record whether the Pod turns off at 43200 s. *Accept:* behavior documented; P4 handles it (see P4-6).
- [ ] **P0-7 Real DB snapshots.** Copy a real `free-sleep.db` and the two JSON files from a Pod that has used the current release for a while (and, if possible, one that is a couple of releases old). Strip nothing; keep them out of git (put them under `server/test/fixtures/private/`, add to `.gitignore`). Use them only in P2 and P10 rehearsals. *Accept:* files exist locally; `.gitignore` covers them.
- [ ] **P0-8 Fork identity.** The project is named **eightless** and has no repo yet: create it (owner action), or use the `OWNER/eightless` placeholder until it exists. Decide the new repo URL and replace every upstream reference listed in 2.3 item 10. Remove or replace the PayPal and Discord links. Sentry: make the DSN come from an env var; default to disabled. *Accept:* `grep -rniE "throwaway31265|ingest.us.sentry.io|paypal" . --exclude-dir=node_modules --exclude-dir=.git` returns nothing outside docs that deliberately mention upstream.
- [ ] **P0-9 Baseline tests.** Run what exists today: `python -m unittest discover -s biometrics/tests -v`, `python -m unittest discover -s scripts/tests -v`, `node --test tests/scheduling.test.mjs`, server and app typecheck and lint. Record which pass. *Accept:* the pre-existing failures (if any) are written down so nobody blames the rewrite for them.
- [ ] **P0-10 RAW record inventory.** On the Pod 4, list the distinct record `type` values in a current `/persistent/*.RAW` file and dump one `bedTemp`, one `frzTemp` and one `log` record with their field names. Check specifically whether any field is an ambient/room temperature or humidity reading, and how often it is written. *Accept:* the findings file names each field and its units, or states that no room temperature is present.

**Gate P0:** findings file reviewed by the owner; D3, D11 and TS/ESLint compatibility settled.

### P1. Workspace, tooling, CI

- [ ] **P1-1 Root workspace.** Root `package.json` with workspaces `shared`, `server`, `app`; `engines.node` `>=24`; scripts `lint`, `format:check`, `typecheck`, `test`, `build`. Single root lockfile. *Accept:* `npm ci && npm run typecheck` works from a clean clone.
- [ ] **P1-2 TS config.** `tsconfig.base.json` with the flags in 3.3; per-package configs extend it. *Accept:* each package typechecks with zero errors on an empty `src/index.ts`.
- [ ] **P1-3 ESLint flat config and Prettier.** One `eslint.config.js` with per-package blocks. `prettier.config.js` with the Tailwind plugin for `app/`. `.editorconfig`. *Accept:* `npm run lint` and `npm run format:check` pass. Add a deliberate violation of each restricted rule in a scratch file and confirm the lint run fails on each (guard check).
- [ ] **P1-4 Shared package.** `@free-sleep/shared` exporting: Zod 4 schemas for settings, schedules, alarm, device status, metrics rows, services/feature flags, server health; the time-zone list; constants (days, temperature range 55–110, level range); pure helpers moved from `scheduleTiming.ts` and the app's `scheduleValidation.ts`. Port the legacy shapes from `server/src/db/*Schema.ts` and `app/src/api/*Schema.ts` and delete the "keep in sync" duplicates. *Accept:* old server schemas and old app schemas are provably identical to the shared ones for every field in use (write a test that parses a captured settings/schedules JSON with both the old and new schema and compares).
- [ ] **P1-5 Test setup.** Vitest in `shared` and `server`; Testing Library in `app`; Playwright in a `e2e/` folder at the root. Port `tests/scheduling.test.mjs` cases to Vitest in `shared` (the helper is pure). *Accept:* ported cases pass; `node --test tests/scheduling.test.mjs` is deleted only after the Vitest version passes.
- [ ] **P1-6 CI.** Workflows: lint+format+typecheck (matrix over packages), unit tests, Python tests (keep the existing Python 3.9/3.10 × cbor2 matrix), build, dirty-tree check, Playwright. *Accept:* a PR with a failing test in each job turns that job red.
- [ ] **P1-7 Server bundle.** Bundle the server to `server/dist/server.mjs` with source maps; external: the native SQLite module only; copy `server/drizzle/` into `dist/`; emit `dist/package.json` listing runtime dependencies. Decide how the Pod installs runtime deps (D5) and update nothing on the Pod yet. *Accept:* `node --env-file=.env.local server/dist/server.mjs` starts on a dev machine.
- [ ] **P1-8 Local dev.** `npm run dev` starts the server with `FakeDriver` and an in-memory or temp-file DB, and the Vite app proxying `/trpc` and `/api`. Keep `VITE_POD_IP=<ip> npm run dev` for the app against a real Pod. *Accept:* one command gives a working UI on a laptop with no hardware.
- [ ] **P1-9 Sentry opt-in.** DSN only from env (`SENTRY_DSN`); no DSN means no SDK init. Keep the existing UI toggle (`sentryLogging.enabled`) as a second gate. Remove source-map upload from `build`. *Accept:* with no DSN set, no network call to Sentry is attempted (test with a mocked transport).
- [ ] **P1-10 Hooks.** Pre-commit: format check and lint on staged files. *Accept:* a commit with a lint error is blocked.

**Gate P1:** CI green on an empty feature set; a laptop dev loop works.

### P2. Data layer (SQLite + Drizzle)

Schema is in section 9. Read it first.

- [ ] **P2-1 Drizzle schema** for existing tables (`sleep_records`, `vitals`, `movement`) matching the Prisma-created columns, indexes and unique constraints exactly, plus the new tables in section 9. *Accept:* `drizzle-kit pull` against a real DB snapshot (P0-7) produces no diff for the three existing tables.
- [ ] **P2-2 Baseline migration** hand-edited per rule 4.2, then incremental migration(s) for new tables. Migrations folder committed. *Accept:* applying migrations to (a) an empty file and (b) the real snapshot both succeed; (b) leaves the three existing tables' rows untouched (row counts and a checksum of one table before and after).
- [ ] **P2-3 Connection module.** Open the DB, set PRAGMAs (D3), run migrations, expose a typed `Db`. One module owns the connection. WAL checkpoint on shutdown (replaces `disconnectPrisma`). *Accept:* a test opens two connections to a temp file, writes from each, and sees no `SQLITE_BUSY`.
- [ ] **P2-4 Repositories** (thin, typed functions, no generic repository class): `settings`, `schedules`, `featureFlags`, `serviceHealth`, `jobRuns`, `kvMeta`, `presenceEvents`, `metrics` (sleep, vitals, movement queries), `autopilot`. Each returns Zod-validated shapes from `@free-sleep/shared`. JSON columns are parsed with Zod on read. *Accept:* each repository has tests against an in-memory DB.
- [ ] **P2-5 Defaults.** Port the default settings and schedules from `server/src/db/settings.ts` and `schedules.ts` (read those files; they were not reviewed while writing this plan). New installs get them. *Accept:* a fresh DB boots with a valid settings row and 14 schedule rows (2 sides × 7 days).
- [ ] **P2-6 Legacy import** per rules 4.3 and 4.4, in `server/src/db/legacy/`. Includes `servicesDB.json` only for the feature flags (`biometrics.enabled`, `sentryLogging.enabled`); job-status fields in it are runtime health and are not imported. *Accept:* run it on the real JSON snapshots; the result, read back through the repositories and serialized, deep-equals the original JSON for every field the old schema defines. Then corrupt one field and confirm the import fails with a path-specific message, nothing is written, and the JSON files are untouched.
- [ ] **P2-7 Metrics JSON validation.** `sleep_records.present_intervals` and `not_present_intervals` are JSON strings written by Python. Parse and validate them with a Zod schema when reading (replaces ad-hoc handling in `loadSleepRecords.ts`). A row that fails validation is reported in the response as `invalid` with its id, not dropped and not "fixed". *Accept:* a test with a malformed row.
- [ ] **P2-8 Remove LowDB and Prisma** from the server once nothing imports them. *Accept:* `grep -rn "lowdb\|prisma" server/src server/package.json` returns nothing except the legacy importer's own file-reading code (which reads JSON with `fs`, not LowDB).

**Gate P2:** migration + import rehearsed on real snapshots; no `SQLITE_BUSY`; Python test insert works against the new DB (run `biometrics/db.py` `insert_vitals` against a migrated temp DB).

### P3. Hardware driver (`PodDriver`)

- [ ] **P3-1 Interface.** In `server/src/driver/`:
  ```
  PodDriver {
    getStatus(): Promise<DeviceStatus>
    setPower(side, on: boolean): Promise<void>
    setTargetTemperature(side, temperatureF: number): Promise<void>
    setRemainingSeconds(side, seconds: number): Promise<void>
    prime(): Promise<void>
    setAlarm(side, alarm): Promise<void>; clearAlarm(): Promise<void>
    setHubSettings(partial): Promise<void>
    events: AsyncIterable<DriverEvent>   // status snapshots, gestures, connection state
    close(): Promise<void>
  }
  ```
  Away-mode "control both sides" stays **above** the driver in the device service (it is policy, not protocol). Read `alarmScheduler.ts`, `routes/alarm/alarm.ts`, `updateDeviceStatus.ts` and `frankenMonitor.ts` first so the interface covers everything they call (the names above are a starting point, not a verified complete list). *Accept:* every `executeFunction(...)` call site in the old code has a driver method that replaces it.
- [ ] **P3-2 Protocol module** `driver/franken/`: command table (from `deviceApi.ts`), request framing (`\n\n` separator), response parsing (`key = value` lines validated by Zod, as in `loadDeviceStatus.ts`), CBOR settings encode/decode, level↔°F conversion. All pure and unit-tested. *Accept:* every P0-5 fixture parses to the expected `DeviceStatus`; property test: for every integer level in [-100, 100], `levelFromF(fFromLevel(level))` is within 1 level of the input.
- [ ] **P3-3 Connection manager.** Port `frankenServer.ts`, `unixSocketServer.ts`, `messageStream.ts`, `sequentialQueue.ts`: one request in flight, response timeout 10 s, stale-socket close on timeout, reconnect with backoff (current: 10 attempts, 25 s timeout). Expose connection state as a union (`connecting | connected | failed(reason)`) feeding health. *Accept:* tests with a fake Unix socket server cover timeout, mid-message disconnect and reconnect.
- [ ] **P3-4 Monitor and gestures.** Replace `FrankenMonitor`: a single poller emits `status` events (interval to be chosen from today's behavior; read `frankenMonitor.ts`) and `gesture` events (double/triple/quad tap per side). Gesture *policy* (increment/decrement temperature by `amount`, alarm snooze/dismiss, which is a TODO in the old code) lives in a separate small module that reads settings. *Accept:* with `FakeDriver`, a scripted gesture changes the target as configured; the old "alarm taps are skipped with a warning" behavior is preserved unless you implement snooze/dismiss, which is optional and must have tests.
- [ ] **P3-5 Pod-variant adapters.** Anything that differs between Pod 3/4/5 (hub/cover version strings, socket path discovery, status field differences) is normalized in `driver/adapters/` so the rest of the code sees one `DeviceStatus`. Port `config.ts` socket-path discovery (`dac_sock_path.txt`, Pod 3 `/deviceinfo/dac.sock`, Pod 4/5 `/persistent/deviceinfo/dac.sock`) into this layer. *Accept:* one adapter test per fixture model. Models without fixtures are listed in the findings file and in a code comment at the adapter.
- [ ] **P3-6 FakeDriver.** In-memory implementation with a controllable clock, scriptable status, scriptable gestures, and a call log for assertions. Used by dev mode, unit tests and Playwright. Replaces the `remoteDevMode` branches. *Accept:* nothing outside `driver/` and `main.ts` checks for dev mode.
- [ ] **P3-7 Recorder (dev tool).** A flag that wraps `FrankenDriver` and appends raw request/response pairs to a file, for future fixtures. Off by default. *Accept:* enabling it produces a fixture file that P3-2 can parse.

**Gate P3:** `FrankenDriver` verified on a real Pod in a dev-server session (read status, set temperature, power on/off, prime) before moving on.

### P4. Scheduling engine

Spec is in section 7. Read it first.

- [ ] **P4-1 Planner (pure).** `planEvents({ settings, schedules, now, from, to }) → PlannedEvent[]` with Luxon. No I/O. *Accept:* property tests described in 7.5.
- [ ] **P4-2 Ledger.** `job_runs` repository with insert-if-absent semantics keyed by `(job_key, fire_at)`. *Accept:* inserting the same key twice returns "already ran".
- [ ] **P4-3 Runner.** Tick loop (default every 15 s). Reads the cursor from `kv_meta`, asks the planner for events in `(max(cursor, now − grace), now]`, executes due ones in order through the device service, writes the ledger, advances the cursor. Honors the clock gate (`isSystemDateValid`) and settings (`awayMode`, `scheduleOverrides`, `rebootDaily`, `primePodDaily`, feature flag `biometrics`). *Accept:* runner tests with a fake clock and `FakeDriver`.
- [ ] **P4-4 Edit semantics.** Saving settings or schedules sets the cursor to `now` so an edit never back-fires events in the past. *Accept:* test: schedule step at 22:10, saved at 22:35, ticks at 22:36 → nothing fires.
- [ ] **P4-5 Port every job.** Power on/off, temperature steps, alarm (read `alarmScheduler.ts`, 171 lines, including `scheduleAlarmOverride` and the rule that a powered-off side does not alarm), prime, daily reboot, daily calibration (left and right, biometrics enabled only), post-power-off sleep analysis (window now−12 h to now+1 h, biometrics enabled only). The old 10-minute duplicate guard is replaced by the ledger. *Accept:* a table in the PR maps each old job name to its new event kind; every old job has a test.
- [ ] **P4-6 12-hour cap.** Depending on P0-6, either re-assert power-on near the 43200 s expiry for schedules longer than 12 h, or document that the cap is real and block longer schedules in the UI. *Accept:* the documented behavior matches what hardware does.
- [ ] **P4-7 Status.** Per-kind job health (replaces `alarmSchedule`, `powerSchedule`, `temperatureSchedule`, `primeSchedule`, `rebootSchedule`, `jobs` entries in `serverStatus.ts`) written to `service_health`. A failed event is retried each tick until its grace window ends, then recorded as `missed`. *Accept:* test where the driver throws for 3 ticks then succeeds.
- [ ] **P4-8 Remove `node-schedule`, `chokidar`, `moment-timezone` from the server.**

**Gate P4:** replay test. Build a week of schedules, run the new runner against a fake clock for 8 simulated days including a DST change, and compare the sequence of driver calls with what the old scheduler would have issued for the same data (derive it by reading the old code, listing by hand the expected calls for one day, and asserting the new engine produces exactly that list). No missing, extra or duplicated calls.

### P5. API (Hono + tRPC + Internal REST v1)

Surface is in section 8.

- [ ] **P5-1 App skeleton.** Hono app, request logging, central error mapping (Zod errors → `BAD_REQUEST`, driver connection errors → `SERVICE_UNAVAILABLE`, everything else logged and → `INTERNAL_SERVER_ERROR` with no stack in production), static SPA with history fallback, CORS limited to same origin plus the dev origin from env. *Accept:* `app.request()` tests for each.
- [ ] **P5-2 tRPC context and procedures.** `publicProcedure`, `protectedProcedure` (see D8). Context carries `db`, `driver`, `scheduler`, `autopilot`, `logger`, request origin info. *Accept:* routers are built as factory functions taking their dependencies, so tests pass fakes.
- [ ] **P5-3 Routers** per section 8, one file each. Every input and output has a Zod schema from `@free-sleep/shared`. *Accept:* each procedure has at least one `createCaller` test with `FakeDriver` and an in-memory DB.
- [ ] **P5-4 Live status.** `device.onStatus` subscription (SSE) that yields the latest status when it changes, fed by the driver monitor. The app falls back to polling `device.status` every few seconds if the stream fails. *Accept:* test that a driver status change reaches a subscriber; test that closing the client unsubscribes.
- [ ] **P5-5 Internal REST v1.** Hand-written, minimal, documented in `server/INTERNAL_API.md`, covered by contract tests that use the exact request bodies the Python and shell code send today (copy them from the files in 2.2): `GET /api/deviceStatus`, `GET|POST /api/services` (same JSON shape as the old `ServicesSchema`), `GET|POST /api/metrics/presence`, `GET /api/serverStatus`, and the new `GET /api/internal/context` returning `{ userId, version, branch, hubVersion, coverVersion, timeZone, biometricsEnabled, sentryEnabled }` (loopback only). *Accept:* a test per row of 2.2 that calls the endpoint with the existing request shape and checks the existing response fields.
- [ ] **P5-6 Presence.** `POST` stores transitions in `presence_events` (only when the value changes) and keeps the latest in memory. *Accept:* two identical posts store one row.
- [ ] **P5-7 Auth (D8).** Settings field `apiTokenHash`. When set, `protectedProcedure` requires `Authorization: Bearer <token>` compared with `crypto.timingSafeEqual` after hashing. Requests from `127.0.0.1`/`::1` are always allowed (the Python code and scripts use loopback). Protected: every mutation, `device.rawCommand`, `system.logs`. Read-only status stays open. Add `scripts/fs_token.sh` for SSH recovery (`fs-token set|clear`). *Accept:* tests for no token set, token set + wrong/missing/correct header, loopback exemption. Break the comparison on purpose and watch the wrong-token test fail.
- [ ] **P5-8 Health.** `system.health` and `GET /api/health`: one object with `status: ok | degraded | failed` and component entries `{ name, status, message, since }` for: http, database, migrations, legacyImport, driver, driverMonitor, scheduler (per job kind), clock, python venv present, streamer (from `service_health`), wifi, autopilot. Replaces `serverStatus.ts`'s singleton. `GET /api/serverStatus` (old shape) is kept as an adapter for `debug.sh`. *Accept:* each component can be forced to failed in a test and shows up.
- [ ] **P5-9 Logs.** Port the `/logs` tail feature (read the old `routes/logs/logs.ts`). Bound the response size. *Accept:* test with a large file.
- [ ] **P5-10 System actions.** `system.reboot` (`sudo /sbin/reboot`) and `system.update` (`sudo systemctl start free-sleep-update.service --no-block`), both via `execFile` with fixed arguments. *Accept:* tests assert the exact argv with a fake executor.
- [x] **P5-12 Delete the old REST routes** (`server/src/routes/*`) once the new UI is live and Internal REST v1 tests pass.

**Gate P5:** all procedures covered; contract tests for Internal REST v1 pass; a real Pod dev session drives the API through `curl` and a generated tRPC client script.

### P6. Python seam (minimal, no algorithm changes)

Only these edits to `biometrics/`. Anything else needs the owner's approval.

- [ ] **P6-1 Replace file reads with the context endpoint.** `get_logger.py` and `service_health.py` call `GET /api/internal/context` instead of reading `settingsDB.json`, `servicesDB.json`, `serverInfo.json` and making two separate HTTP calls. Keep the current fallback behaviors (including "enable Sentry if the check fails" — do not change that without asking). *Accept:* Python unit tests with a mocked `urlopen`; with the server unreachable, behavior equals today's.
- [ ] **P6-2 `execFile` for Node-to-Python.** `server/src/python/` replaces `executePython.ts`: `execFile(python, ['-B', script, '--side=left', ...args])` (no shell, no string joining), timeout (default 10 minutes), single-flight per script (the Pod is memory constrained and `resource_usage.py` exists for that reason), exit code and last 4 KB of stderr captured. Results go to `service_health` (`analyzeSleepLeft`, `calibrateRight`, ...), not just logs. *Accept:* tests with a fake executor for success, non-zero exit, timeout and an in-flight duplicate; an argument containing `;` or `$()` appears in argv unchanged.
- [ ] **P6-3 Remove the debug CSV write** (`sleep_detector.py:279`). *Accept:* `detect_movement` no longer touches `server/free-sleep-data/`; `server/free-sleep-data/` is no longer required by anything.
- [ ] **P6-4 Python tests.** Extend `biometrics/tests` to cover P6-1. Keep CI's Python matrix. *Accept:* CI green on 3.9 and 3.10.

### P7. Web app (React 19 + Tailwind 4)

Product requirement: this app is used in a dark bedroom on a phone, often one-handed. Dark-first design, no bright flashes, large touch targets (≥44 px), safe-area insets, no hover-only interactions.

- [ ] **P7-1 Scaffold.** Vite 8, React 19.3, Tailwind 4 with CSS variable design tokens (light + dark, dark default; `prefers-color-scheme` respected), shadcn/ui components, `react-router`, tRPC + TanStack Query provider, error boundary, PWA manifest and icons (reuse `server/public/*.png`). Output to `../server/public/` as today. *Accept:* `npm run build` produces the SPA; Lighthouse accessibility ≥ 95 on the shell.
- [ ] **P7-2 Pages with feature parity.** Port each page by reading its current source:
  - **Control** (`ControlTempPage/*`): circular temperature slider, power button, temperature buttons, side switch, away/priming/water/alarm notifications, alarm override and dismissal. Rebuild the slider as an accessible control (keyboard, `role="slider"`, `aria-valuenow`) using pointer events; keep the lib only if it has React 19 support and passes keyboard tests.
  - **Schedule** (`SchedulePage/*`): day tabs, power section, temperature steps, alarm section, "apply to other days", schedule chart, validation (shared helper), save with dirty tracking and an "unsaved changes" guard. Draft state in a small Zustand store; saving uses the shared Zod schema.
  - **Data** (`DataPage/*`): sleep records, vitals, movement chart, logs.
  - **Settings** (`SettingsPage/*`): time zone (required before scheduling works; show a blocking prompt if unset), temperature format, side names and away mode, taps, daily prime, reboot, biometrics toggle and installation status, Sentry toggle, API token (new), update check and trigger, license.
  - **Status** (`StatusPage/*`): render `system.health` components.
  *Accept:* a parity checklist in the PR lists every control in the old UI and where it lives now; reviewer ticks each.
- [ ] **P7-3 Charts.** Pick Recharts or visx after testing a 7-day vitals series and a one-night movement chart on a mid-range phone (target: 60 fps scroll, no jank). Reproduce the movement "Awake / Light / REM" bucketing only as a labeled *movement level*, not as sleep stages (it is not stage detection; the old code in `MovementChart.tsx` thresholds at 200 and 900). Add the Autopilot timeline chart (P8-9). *Accept:* chart tests render with fixture data; screenshot checked in Playwright.
- [ ] **P7-4 Data layer.** Only tRPC hooks. No Axios. Mutations update the query cache optimistically where reversible (temperature, power) and invalidate otherwise. Handle `UNAUTHORIZED` by prompting for the token. *Accept:* no `axios`, no `@mui/*`, no `moment` in `app/package.json`.
- [ ] **P7-5 Time handling.** Use `Intl.DateTimeFormat` and `date-fns` with the Pod's configured time zone from settings. Remove `moment-timezone`. *Accept:* tests for display at DST boundaries.
- [ ] **P7-6 Accessibility pass.** `jsx-a11y` clean; keyboard reachable; focus visible; colour contrast AA in both themes; reduced-motion respected. Run `design:accessibility-review` or an equivalent manual WCAG 2.1 AA audit. *Accept:* audit notes attached to the PR.
- [ ] **P7-8 E2E.** Playwright against `npm run dev` (FakeDriver, temp DB): set temperature and see it reflected; power toggle; edit and save a schedule and reload; away mode; token prompt; Autopilot toggle and decision list. *Accept:* suite green in CI.
- [x] **P7-9 Delete `app/src` old code and MUI** once parity is signed off.

### P8. Autopilot, Tier 1

Spec is in section 6.

- [ ] **P8-1 Input audit result recorded.** Already established in 2.3 item 1: live inputs are presence and vitals. Confirm by watching a real night: log presence transitions and `vitals` insert times for one night via P5-6 and a read-only query. Record the vitals insert latency and cadence. *Accept:* a short note with the observed cadence; any difference from section 6.2 updates that section first.
- [ ] **P8-2 Pure `decide()`** with the input/output types in 6.3 and the rules in 6.5 (suspend, not-in-bed, night-phase offset, elevated heart rate, decay, pre-wake). No I/O, no clock reads (time is an input). *Accept:* table-driven tests, one per rule, plus the safety tests in 6.7.
- [ ] **P8-3 Baseline function.** `scheduledTargetAt(side, instant)` from the planner: the temperature the schedule alone would have set now. Tested at step boundaries, overnight wrap, before first step (uses `onTemperature`) and when the schedule is disabled. *Accept:* tests.
- [ ] **P8-4 Runner.** Every 5 minutes per side (only when enabled, powered on, not away, not in `temperatureSchedules.disabled` override, presence known). Reads inputs, calls `decide()`, applies through the device service only if the new target differs from the current target by ≥ 1 °F, writes one `autopilot_decisions` row per evaluation (including "no change" with the reason). Each decision row also stores `deviceCurrentF` (to measure the bed's thermal lag). *Accept:* runner tests with fake clock and `FakeDriver`; a driver failure is recorded on the decision row and surfaced in health, and the next tick retries.
- [ ] **P8-5 Manual-override detection.** If the device target differs from the last value Autopilot or the schedule set, treat it as a manual change: suspend Autopilot for that side until the next scheduled event or 60 minutes, whichever is later (constant in config). *Accept:* test: user raises target by 2 °F at 02:00; Autopilot does not touch it until 03:00 or the next step.
- [ ] **P8-7 Config and API.** `autopilot.getConfig`, `autopilot.setConfig` (per side: `enabled`, `profile: 'conservative' | 'standard'`, `maxDeltaF`, individual rule toggles), `autopilot.tonight` (baseline vs applied target vs decisions for the current night), `autopilot.decisions`, `autopilot.nightSummary` (structured, deterministic, see 6.8). Validate config with the shared Zod schema; reject `maxDeltaF` outside 0–5. *Accept:* router tests.
- [ ] **P8-8 Replay tool.** `server/src/autopilot/replay.ts` (run with `tsx`) takes a DB snapshot and a date range, rebuilds each night's presence and vitals inputs from stored data, and prints what `decide()` would have done. Used to tune before anyone enables it. *Accept:* runs on the P0-7 snapshot and prints a per-night summary.
- [ ] **P8-9 UI.** Settings: per-side toggle, profile, max delta, rule toggles, explanation text for each rule, off by default. Control page: a small badge when Autopilot has offset the schedule ("−2°F, restless"), plus a one-tap "Pause tonight". Data page: Autopilot timeline chart showing the baseline, the three offsets and the applied target against the night, plus the morning brief. *Accept:* Playwright test enabling it and seeing decisions appear with `FakeDriver` scripted inputs.
- [ ] **P8-10 Safety review.** A written checklist in the PR confirming each item in 6.7 has a test and that you broke each guard once and saw its test fail.
- [ ] **P8-11 Morning brief (template, no LLM).** `autopilot.morningBrief` returns structured data and a short plain-language text built from fixed templates over the previous night: time in bed, wake-ups (from `sleep_records`), heart-rate and HRV averages with sample counts, the schedule baseline, what Autopilot changed and when (from the decision log, with each decision's `reason`), and one line saying whether Autopilot was suspended and why. It never states a sleep stage and never makes a health claim. Shown on the Control page the next morning and on the Data page. *Accept:* snapshot tests over synthetic nights, including a night with Autopilot off, a night with a manual override, and a night with no data.

### P9. Firewall, install and ops scripts

- [ ] **P9-1 Firewall (D11).** Replace `block_internet_access.sh` / `unblock_internet_access.sh` with an idempotent ruleset.
  - If `nft` exists: one file `/persistent/free-sleep-data/firewall.nft` defining a table `inet free_sleep` with chains for input/output; load with `nft -f` (atomic); unblock = `nft delete table inet free_sleep` (idempotent).
  - Otherwise: a dedicated chain `FREESLEEP` (v4 and v6) built with `iptables-restore --noflush` from a generated file; jumps from INPUT/OUTPUT inserted only if absent (`-C` first); unblock flushes and deletes the chain and the jumps.
  - Allowed: loopback, established/related, RFC1918 + link-local + ULA, NTP (UDP 123), optionally the Sentry ranges when `ALLOW_SENTRY` is not `false` (keep today's default; make the IP list a data file rather than inlined in the script, since it goes stale).
  - Persist across reboot the way the Pod does today (`/etc/iptables/*.rules`) or via a small systemd unit; **verify** which one the Pod's boot actually uses in P0-2.
  *Accept:* running block twice yields identical `iptables -S`/`nft list ruleset`; unblock restores the pre-block rules exactly (compare saved output); both v4 and v6 covered.
- [ ] **P9-2 Dead-man switch for testing.** `block_internet_access.sh --test 120` applies the rules and automatically reverts after 120 seconds unless `--confirm` is run, so a mistake over SSH cannot lock the owner out. Use it for every rehearsal. *Accept:* test by blocking SSH access on purpose from a second host and watching it revert.
- [ ] **P9-3 `install.sh`.** Change per section 4: point to the fork URL, no `npm run migrate`, install runtime deps per D5, keep backup, start service, poll `/api/health`. Also stop writing `serverInfo.json` paths that no longer exist if you move it (Python and `debug.sh` read `server/src/serverInfo.json`; the new `context` endpoint replaces Python's read, and `debug.sh` should call `/api/health` instead). Keep sudoers lines byte-compatible with the old ones (they are matched with `grep -Fx`). *Accept:* shellcheck clean; run on a Pod that has the old release installed and on a clean Pod.
- [ ] **P9-4 `update.sh` / `update_service.sh`.** Fork URLs; success also requires the health check from P9-3. Keep the `/persistent/free-sleep-maintenance` guard design. *Accept:* simulate failure (break the new server on purpose); the previous release is restored and the old server comes up on the migrated DB.
- [ ] **P9-5 `reset_db.sh`, `reset.sh`, `debug.sh`.** `reset_db.sh`: stop services, delete the DB files, start (migrations run at boot). `debug.sh`: print `/api/health` and DB table row counts. *Accept:* each run end-to-end on a Pod.
- [ ] **P9-6 `shellcheck` and `bats`** (or plain shell tests) for the scripts that can run off-device (firewall rule generation, `fs_token.sh`). Add to CI. *Accept:* CI job.
- [ ] **P9-7 Docs.** Update `README.md`, `INSTALLATION.md` (fork URL, new commands, Autopilot), `server/API.md` → generated or replaced by `INTERNAL_API.md` and the tRPC router docs, `biometrics/BIOMETRICS.md` (only the Node-contract parts), `AGENTS.md` (paths, commands, hotspots). *Accept:* an engineer who has only the repo can run the dev loop from the README in under 10 minutes.

### P10. Cut-over rehearsal and release

- [ ] **P10-1 Migration rehearsal.** Take copies of at least two real Pods' data (P0-7). In a VM or on a spare Pod: install the *old* release, load the data, run the *new* `update.sh` path. Check settings, schedules, metrics and feature flags are intact in the UI. *Accept:* signed-off checklist.
- [ ] **P10-2 Old-updater path.** The first update on an existing Pod is run by the *old* `update.sh`/`update_service.sh`. Execute that exact path with the old scripts. *Accept:* success on a Pod with the old release.
- [ ] **P10-3 Rollback rehearsal.** Make the new install fail health on purpose; verify the old release returns and works with the migrated DB (rule 4.1) and the untouched JSON (rule 4.3). *Accept:* old UI loads; schedules present (as of the import time).
- [ ] **P10-4 Soak.** One full week on a real Pod with `FakeDriver` *off*: every scheduled event fired once (check `job_runs`), no `SQLITE_BUSY` in logs, memory stable (note RSS at start and end; the old process is the comparison), streamer healthy, daily reboot happened. Autopilot disabled for the first 3 nights, then enabled with `conservative`. *Accept:* the soak report lists events expected vs fired.
- [ ] **P10-5 Release.** Tag, build, commit `server/dist` and `server/public`, bump the version in the single place the code reads it (replace `serverInfo.json` with a generated build constant plus the same JSON file for compatibility with the old updater's `print_json_if_exists`; **verify** what else reads it first).

---

## 6. Autopilot Tier 1 specification

### 6.1 What it is, and what it is not

A bounded, deterministic controller that adjusts each side's target temperature by a small offset from the schedule, using signals the Pod already has. It is not sleep staging and it does not claim to be. The README says only heart rate has been validated; HRV and breathing rate may be inaccurate. Heart rate is used as a trend relative to the person's own night, never as an absolute threshold.

Default state: **off**, per side.

Design basis: Eight Sleep's public description of Autopilot is "offsets applied on top of the temperature you selected", cooler to favor deep sleep, warmer to favor REM, with the previous night's stage totals scaling the offset. This plan reproduces the *structure* (baseline plus bounded offset) and the best-evidenced *pattern* (cooler early, warmer late). It cannot reproduce stage-aware control, because eightless has no sleep-stage estimate. Section 6.9 lists what is publicly known and what is not.

### 6.2 Inputs (all provided to `decide()` as plain data)

| Input | Source | Live? |
|---|---|---|
| `now`, time zone | clock + settings | yes |
| `baselineF` | planner: what the schedule alone says now | yes |
| `deviceTargetF`, `isOn`, `secondsRemaining` | `PodDriver.getStatus()` | yes |
| `present`, `presentSince`, `absentSince` | presence events (P5-6) | yes |
| `heartRate5m[]` | `vitals` rows for tonight (5-minute buckets, written live) | yes, with up to ~5 min latency (**verify** in P8-1) |
| `alarm` (time, enabled) | schedules | yes |
| `sleepOnset` | `presentSince` of the current stay in bed | yes |
| `plannedWake` | next enabled alarm instant, else the schedule's `power-off` instant | yes |
| `deviceCurrentF` | `PodDriver.getStatus()` (logged only, used to measure the bed's thermal lag; not a rule input) | yes |
| `lastAutopilotTargetF`, `lastDecisionAt`, `holdUntil`, `manualSuspendUntil` | decision log | yes |

### 6.3 Types (sketch; put the real ones in `@free-sleep/shared`)

```ts
type AutopilotInput = {
  now: number; // epoch seconds
  baselineF: number;
  deviceTargetF: number;
  presence: { present: boolean; since: number };
  heartRateBuckets: ReadonlyArray<{ timestamp: number; heartRate: number }>;
  alarm: { enabled: boolean; time: number } | undefined; // next alarm instant
  sleepOnset: number; // epoch seconds
  plannedWake: number; // epoch seconds
  previous: { appliedTargetF: number; decidedAt: number; holdUntil: number } | undefined;
  config: AutopilotConfig;
};

type AutopilotDecision =
  | { kind: 'no-change'; reason: AutopilotReason }
  | { kind: 'set-offset'; offsetF: number; targetF: number; holdUntil: number; reason: AutopilotReason }
  | { kind: 'suspended'; reason: 'manual-override' | 'away' | 'powered-off' | 'schedule-override' | 'alarm-active' };
```

### 6.4 Config (defaults in one place; every number is a starting point that has **not** been tuned on real data)

| Key | Conservative | Standard | Meaning |
|---|---|---|---|
| `maxDeltaF` | 2 | 3 | Hard cap on |target − baseline|. Never exceeds 5 even if the user edits config. |
| `minChangeIntervalMin` | 20 | 15 | No more than one change per side in this interval. |
| `stepF` | 1 | 1 | Size of one adjustment. |
| `phaseCurveEnabled` | true | true | Turns the night-phase base offset on or off (the whole controller is still off by default). |
| `phaseCoolF` | −1 | −2 | Base offset during the first half of the night (negative = cooler). |
| `phaseWarmF` | +1 | +1 | Base offset during the second half. |
| `phaseRampMin` | 30 | 30 | Linear ramp between the two phases around the midpoint, so the target never jumps. |
| `hrElevatedZ` | 1.5 | 1.0 | Heart-rate z-score vs tonight's rolling median that counts as "elevated". |
| `coolHoldMin` | 30 | 30 | How long a cooling offset is held before decaying. |
| `decayStepMin` | 15 | 10 | Each step toward baseline after hold. |
| `preWakeLeadMin` | 45 | 45 | When pre-wake warming starts before the alarm. |
| `preWakeMaxF` | +2 | +3 | Maximum total warming offset including the phase offset. Must be ≤ `maxDeltaF`. |
| `absentResetMin` | 15 | 15 | Absence this long resets the night's context. |

### 6.5 Rules

The target is the schedule baseline plus three offsets that are computed independently and then summed and clamped (6.6): the **phase offset**, the **reactive offset**, and the **pre-wake offset**. Evaluate in this order.

1. **Suspend** (return `suspended`): side in away mode; side off; `scheduleOverrides.temperatureSchedules.disabled` is true and not expired; manual override active (P8-5); alarm vibrating. All offsets are frozen, nothing is applied.
2. **R1 Not in bed:** `present` false. All offsets decay toward zero through R4 and nothing else runs. Absence of at least `absentResetMin` also clears the reactive offset's hold timer. Phase offset is not applied while absent.
3. **R2 Night-phase offset (base offset).** Let `progress = (now − sleepOnset) / (plannedWake − sleepOnset)`, clamped to [0, 1]. The offset is `phaseCoolF` for `progress < 0.5`, `phaseWarmF` after, with a linear ramp of `phaseRampMin` minutes centered on the midpoint. If `plannedWake − sleepOnset` is under 3 hours, or `plannedWake` is in the past, the phase offset is 0. If a person gets out of bed and returns (absence under `absentResetMin`) the same `sleepOnset` is kept; after a longer absence a new `sleepOnset` starts only if it is before the schedule's `power-off`. Rationale and limits: section 6.9 (item 3).
4. **R3 Elevated heart rate (reactive offset).** With at least 6 buckets for tonight, compute the rolling median and MAD of heart rate. If the latest bucket's robust z-score ≥ `hrElevatedZ` for two consecutive buckets and the person is present, add `−stepF` to the reactive offset, hold `coolHoldMin`. (Rationale: a sustained rise relative to their own night often accompanies feeling warm or waking. This is a heuristic, not a published Eight Sleep rule.)
5. **R4 Decay:** if a reactive offset exists and `holdUntil` has passed, move it one `stepF` toward zero every `decayStepMin`.
6. **R5 Pre-wake warming:** if an alarm is enabled and `now` is within `preWakeLeadMin` before it, the pre-wake offset rises by `stepF` every 15 minutes up to `preWakeMaxF` (counting the phase offset already applied), never above the alarm temperature, stopping 5 minutes before the alarm so the alarm job owns the final change. While it is active the reactive cooling offset is cleared.
7. **Otherwise** `no-change`.

### 6.6 Output handling

- `offsetF = phaseOffsetF + reactiveOffsetF + preWakeOffsetF`; `targetF = clamp(baselineF + offsetF, baselineF − maxDeltaF, baselineF + maxDeltaF)` then clamp to the hardware range 55–110. The clamp is a safety bound, not "fixing" bad input. Out-of-range *inputs* (for example `maxDeltaF = 9`) are rejected by config validation, not clamped.
- Apply only if `|targetF − deviceTargetF| ≥ 1`.
- Always write a decision row with the inputs snapshot, the three offsets separately, and the rule that fired.

### 6.7 Safety requirements (each needs a test, and you must break the guard once to prove the test catches it)

1. Offset never exceeds `maxDeltaF` and never leaves 55–110.
2. At most one change per `minChangeIntervalMin` per side.
3. Never acts when off, away, absent-with-no-offset, or during a schedule override.
4. A manual change by the user suspends Autopilot (P8-5).
5. When Autopilot is disabled, or the process starts with no memory of its offset, the next tick moves the target back toward baseline only if the device target differs from baseline *and* the last decision row says Autopilot set it; it does not otherwise touch a user's setting.
6. Driver failure never leaves an unrecorded intended change; the decision row shows `applied: false` and the error.
7. Alarm job always wins at alarm time.
8. Autopilot cannot run before the clock gate passes.
9. The phase offset never changes the target by more than `stepF` per tick (the ramp in R2 enforces this); a test sweeps `progress` from 0 to 1 and asserts no jump.
10. `preWakeMaxF` greater than `maxDeltaF`, or `maxDeltaF` greater than 5, is rejected by config validation.

### 6.8 Future hook (do not build)

`autopilot.nightSummary` returns structured JSON for a night: schedule, decisions, offsets applied, presence intervals, heart-rate summary. A separate device on the LAN could turn that into a morning brief with an LLM and push suggested config back through tRPC. The Pod itself stays offline. Nothing in this plan calls an LLM.

### 6.9 What is publicly known about Eight Sleep Autopilot (researched 2026-10-30)

Every source below is the company's own material, a company-funded paper, or a secondary summary of them. Eight Sleep does not publish offset sizes, timing, the sleep-stage classifier, the thermal model or the weighting between inputs. Any number in this plan is ours.

| # | What is claimed | Source and reliability | Can eightless use it? |
|---|---|---|---|
| 1 | Autopilot applies **offsets on top of the temperature the user selected** (cooler to promote deep sleep, warmer to promote REM). | Company blog on its SLEEP 2025 presentation: [Eight Sleep research post](https://www.eightsleep.com/blog/research-finds-the-pod-can-boost-sleep-and-cardiovascular-metrics-with-real-time-temperature-adjustments-based-on-your-sleep-stages/). Company-run, 34 people, Oura ring as the measurement device, no peer-reviewed version found. | **Yes, structure only.** Baseline + bounded offset is the design in 6.5. |
| 2 | Core inputs: estimated deep-sleep need and REM need (from last night), **current sleep stage**, **room temperature change**, preferred bed temperature per phase of night, **biological sex**, **age**. | [Eight Sleep help article on Autopilot](https://www.eightsleep.com/blog/are-you-making-the-most-of-autopilot-discover-the-pods-intelligent-sleep-assistant/) (describes 3.0). | **Partly.** "Preferred temperature per phase" is the user's schedule, which we already have. Stage, stage-need and room temperature are discussed in rows 4 to 6. Sex and age: see row 8. |
| 3 | **Cool early, warm late.** Peer-reviewed free-living study, 54 people: cooler first half of the night gave +14 min deep sleep in men and +9 min REM in women; warmer second half gave +23 min light sleep in men; sleeping heart rate −2%, HRV +7% with the Pod on. | [Moyen et al., Bioengineering 2024 (PubMed)](https://pubmed.ncbi.nlm.nih.gov/38671774/). Company-funded, several authors are employees or shareholders; the abstract and the figure disagree on how many nights were measured; **the text gives no numeric temperatures.** | **Yes, as the direction of the base offset (R2).** The magnitudes (−1/−2 °F early, +1 °F late) are our conservative guesses, not from the paper. |
| 4 | Previous night **deep sleep under 15% or REM under 20%** makes Autopilot increase the offset size. Reported effect: deep sleep +4.7 min (+10%) a night, HRV +4.9 ms, sleeping HR −2.3 bpm. | Same SLEEP 2025 post as row 1. Same caveats. | **No.** It needs a sleep-stage estimate. `sleep_records` holds presence intervals, not stages; the README says only heart rate is validated. Listed as out of scope in 6.10. |
| 5 | **Sleep staging** comes from a piezoelectric sensor in the mattress layer (breathing, heartbeat, movement) and a classifier into light/deep/REM. | Secondary summary of patents: [Parola Analytics](https://parolaanalytics.com/parolanews/eight-sleep-autopilot-pod-patents/) (US 12,274,564 named; the page gives no classifier details). | **No.** We have the same kind of raw signal (piezo) but not the classifier or ground truth to build one. |
| 6 | **Room temperature**: "if your room is 5 °F colder one night, Autopilot adjusts the Pod to be warmer." | Eight Sleep help article (row 2). The size of the adjustment is not given. | **Maybe.** The biometrics loader already reads `bedTemp` and `frzTemp` record types (`biometrics/load_raw_files.py`); whether `bedTemp` carries a room temperature on a Pod 4 is **unverified**. Task P0-10 checks. Not a Tier 1 rule until verified and tuned. |
| 7 | **Autopilot 4.0** (launched 2026-04-23): predicts the night from daytime data (Apple Health / Health Connect: workouts, activity, recovery) and manual tags (**late meal, alcohol, stress, hard session**); pre-adjusts curves and timing before bed (for example alcohol: bed cools earlier; hard workout: a different profile); writes a plain-language **morning brief**; compares each member to their own history and to an age/sex cohort. | [Fitt Insider press summary](https://insider.fitt.co/press-release/eight-sleep-launches-autopilot-4-0-a-sleep-agent-that-predicts-and-responds/) and [The 5K Runner hands-on](https://the5krunner.com/2026/04/30/eight-sleep-autopilot-4/). Marketing plus one skeptical reviewer, who notes the bed's temperature lag is unmeasured and doubts that predicting adds much over live adjustment. "One billion hours of sleep data" is a company claim. | **Morning brief: yes, as a template** (P8-11). **Tags and wearable data: not in this plan.** No published effect sizes exist, so any mapping would be invented. Health-app integration would need a companion app. Decided against (12). |
| 8 | Biological sex and age are inputs. The Moyen study found different responses by sex. | Rows 2 and 3. | **Not by default.** One company-funded study is thin evidence for sex-specific defaults. Decided against (12). |
| 9 | Hardware is multi-zone: each side is controlled independently. | Patent summary (row 5). | Already how the Pod works. |

What this means for the controller: the phase offset (R2) is the main thing the public evidence supports, and it is a fixed curve across the night. The reactive heart-rate rule (R3) is our own addition. Neither has been validated on eightless users. The replay tool (P8-8), the decision log and the one-week soak (P10-4) are how that evidence gets built.

One open measurement question from the Autopilot 4.0 review is cheap to answer ourselves: how long the bed takes to reach a new target. Every decision row logs `deviceCurrentF` next to `deviceTargetF`, so after a few nights the lag per degree and per starting temperature can be read straight from the log. If the lag is long, `preWakeLeadMin` and any future pre-cooling lead time should be set from it.

### 6.10 Not buildable with the data we have

- Stage-aware offsets and the "low deep/REM last night" escalation (needs sleep staging).
- Cohort comparison against other users (needs a server and other users' data; eightless is local-only).
- Daytime-context prediction from Apple Health or Health Connect (needs a phone-side integration).
- Snoring-based adjustment and bed elevation (not Pod 4 features as far as the sources show; not investigated).

---

## 7. Scheduling engine specification

### 7.1 Event model

```ts
type PlannedEvent = {
  key: string;            // stable: `${kind}:${side ?? 'both'}:${localDate}:${HH:mm}`
  at: number;             // epoch seconds, UTC
  kind: 'power-on' | 'power-off' | 'set-temperature' | 'alarm' | 'prime' | 'reboot' | 'calibrate' | 'analyze-sleep';
  side?: 'left' | 'right';
  payload: unknown;       // validated per kind
};
```

### 7.2 Planning rules (port exactly; tests in 7.5)

- A schedule belongs to a *day of the week and a side*. Its anchor date is that weekday's date.
- `power-on` at `anchorDate @ power.on` if `power.enabled` and the side is not in away mode. Sets power on and target = `power.onTemperature`.
- `set-temperature` at each `temperatures[time]`: calendar date = `anchorDate` if `time >= power.on`, else `anchorDate + 1` (the overnight rule from `scheduleTiming.ts`).
- `power-off` at `power.off`: date = `anchorDate` if `off >= on`, else `anchorDate + 1`. Also schedules `analyze-sleep` at the same instant (biometrics enabled only).
- `alarm`: port from `alarmScheduler.ts`, including `alarmTemperature`, vibration settings, the `scheduleOverrides.alarm` time override and expiry, and "no alarm if the side is off". Read the file; it was not reviewed while writing this plan.
- `scheduleOverrides.temperatureSchedules.disabled` (until `expiresAt`) suppresses `set-temperature`.
- `prime` daily at `primePodDaily.time` if enabled. `reboot` daily at (prime hour − 1):prime minute if `rebootDaily`. `calibrate` left at prime hour :00 and right at :30 when biometrics is enabled. Keep today's arithmetic (including `onHour - 1` at hour 0, which wraps in the old code; decide the correct behavior, write a test, and record it in the PR).
- Time zone from settings. If `timeZone` is unset (the old code returns early on `null`), plan nothing and report `scheduler: degraded, "time zone not set"`.
- Wall-clock times that do not exist (spring forward) fire at the first valid instant after the gap. Times that occur twice (fall back) fire once, at the first occurrence.

### 7.3 Runner rules

- Tick every 15 s. Cursor in `kv_meta('scheduler_cursor')` (epoch seconds).
- Window = `(max(cursor, now − graceFor(kind)), now]`. Grace per kind (constants in one file): power and temperature 20 min, prime 30 min, reboot 10 min, calibrate 60 min, analyze 6 h, alarm 2 min (a late alarm is worse than a missed one).
- State-like events (`power-on`, `power-off`, `set-temperature`): if several are due for the same side after downtime, apply only the latest of each group, in order power → temperature.
- Delivery: state-like and idempotent kinds are written to the ledger **after** success (at-least-once, retried each tick inside the grace window). Non-idempotent kinds (`alarm`, `prime`, `reboot`, `calibrate`, `analyze-sleep`) are written **before** execution (at-most-once). Reboot in particular must be recorded before `sudo /sbin/reboot` runs so it cannot loop.
- The runner never enforces state. After an event runs, a manual change stays until the next event.
- Gate: no events until `isSystemDateValid()` (year ≠ 2010), checked every tick.

### 7.4 What the old tests encoded (keep them)

`tests/scheduling.test.mjs` tests power-schedule duration validity (under 24 h valid, overnight and daytime; equal on/off and empty strings invalid) and imports `getDayIndexForSchedule` for the day-index rule. Only the first 30 lines were read while writing this plan, so read the whole file and port every case. Add the new cases in 7.5.

### 7.5 New tests required

- Fake clock, `America/Los_Angeles`, across spring-forward and fall-back nights: every event once.
- Server down 00:00–03:00: on restart, power/temperature catch-up applies only the latest state; alarm older than 2 min is recorded `missed`; reboot is not re-run.
- Cursor advance on save (P4-4).
- Two ticks within the same second do not double-fire (ledger).
- Planner is deterministic: same input twice gives equal output.
- Property: for random valid schedules, `planEvents` over 7 days produces no event whose `key` repeats and every event's `at` is inside its stated local date.

---

## 8. API surface

### 8.1 tRPC routers (all inputs/outputs are Zod schemas from `@free-sleep/shared`)

| Router | Procedures |
|---|---|
| `device` | `status` (query), `onStatus` (subscription), `setSide` (mutation: `{ side, isOn?, targetTemperatureF?, secondsRemaining? }`), `prime`, `setHubSettings` (LED brightness and other settings from `deviceStatusSchema`), `clearAlarm`, `rawCommand` (protected, validated against the command table) |
| `settings` | `get`, `update` (partial, strict) |
| `schedules` | `get`, `save` (whole document), `preview` (next N planned events, from the planner, for the UI) |
| `alarm` | `trigger` (port of `POST /api/alarm`), `setOverride`, `clearOverride` |
| `metrics` | `sleep.list` `{ side?, from?, to? }`, `sleep.update`, `sleep.delete`, `vitals.list`, `vitals.summary`, `movement.list`, `presence.get`, `summary` (new: per-night rollups over a date range: time in bed, wake-ups, average and minimum heart rate, average HRV and breathing rate, with the sample count for each) |
| `jobs` | `run` (analyze sleep / calibrate, per side), `reboot`, `update` |
| `services` | `get`, `update` (feature flags only: `biometrics.enabled`, `sentryLogging.enabled`), `enableBiometrics` (spawns the sudoers-approved script; returns immediately; progress via health) |
| `system` | `health`, `logs`, `version` (current version, update-available check against the fork URL, with a short timeout and no failure when offline) |
| `autopilot` | `getConfig`, `setConfig`, `tonight`, `decisions`, `nightSummary`, `morningBrief` |

All timestamps in API payloads are epoch seconds (UTC) or ISO-8601 strings with an offset; pick one per field family and document it in the shared schema. Do not mix.

### 8.2 Internal REST v1 (frozen; for Python and shell only)

| Method + path | Caller | Notes |
|---|---|---|
| `GET /api/deviceStatus` | `get_logger.py`, `debug.sh` | Same JSON as today (`hubVersion`, `coverVersion`, ...). |
| `GET /api/services` | `get_logger.py` | Old shape: `{ biometrics:{enabled,jobs:{...}}, sentryLogging:{enabled} }`. |
| `POST /api/services` | `service_health.py`, `enable_biometrics.sh` | Deep-merges a partial body, as today. Loopback only. |
| `GET /api/metrics/presence` / `POST` | `biometric_processor.py` | Same bodies. |
| `GET /api/serverStatus` | `debug.sh` | Old shape, adapted from `system.health`. |
| `GET /api/health` | `install.sh` | New. 200 only when `status` is `ok` or `degraded`. |
| `GET /api/internal/context` | Python (P6-1) | New. Loopback only. |

Any change to a row requires editing the Python or shell caller in the same PR and updating its contract test.

---

## 9. SQLite schema

Existing tables are unchanged (rule 4.1). New tables are sketched below; write the real Drizzle definitions in P2-1. Times are integer epoch seconds unless noted. Use `CHECK` constraints for enums.

```
kv_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL)
  -- legacy_import_at, scheduler_cursor, schema markers

settings(
  id INTEGER PRIMARY KEY CHECK (id = 1),
  user_id TEXT NOT NULL,                -- the old settings.id UUID (Sentry user tag); preserved on import
  time_zone TEXT NOT NULL,              -- validated against the shared list; see P2-5 for "unset" handling
  temperature_format TEXT NOT NULL CHECK (temperature_format IN ('celsius','fahrenheit')),
  reboot_daily INTEGER NOT NULL,
  prime_daily_enabled INTEGER NOT NULL,
  prime_daily_time TEXT NOT NULL,       -- HH:mm
  api_token_hash TEXT                   -- NULL = auth off
)

side_settings(
  side TEXT PRIMARY KEY CHECK (side IN ('left','right')),
  name TEXT NOT NULL,
  away_mode INTEGER NOT NULL,
  schedule_overrides TEXT NOT NULL,     -- JSON, validated by Zod
  taps TEXT NOT NULL                    -- JSON, validated by Zod
)

schedule_days(
  side TEXT NOT NULL, day TEXT NOT NULL,   -- 'sunday'..'saturday'
  power_enabled INTEGER NOT NULL, power_on TEXT NOT NULL, power_off TEXT NOT NULL, power_on_temp_f INTEGER NOT NULL,
  alarm_enabled INTEGER NOT NULL, alarm_time TEXT NOT NULL, alarm_temp_f INTEGER NOT NULL,
  alarm_vibration_intensity INTEGER NOT NULL, alarm_vibration_pattern TEXT NOT NULL, alarm_duration_min INTEGER NOT NULL,
  PRIMARY KEY (side, day)
)

schedule_temperature_steps(
  side TEXT NOT NULL, day TEXT NOT NULL, time TEXT NOT NULL, temperature_f INTEGER NOT NULL,
  PRIMARY KEY (side, day, time),
  FOREIGN KEY (side, day) REFERENCES schedule_days(side, day) ON DELETE CASCADE
)

feature_flags(key TEXT PRIMARY KEY, enabled INTEGER NOT NULL)      -- 'biometrics', 'sentryLogging'

service_health(
  name TEXT PRIMARY KEY, status TEXT NOT NULL, message TEXT NOT NULL, updated_at INTEGER NOT NULL
)

job_runs(
  job_key TEXT NOT NULL, fire_at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running','succeeded','failed','missed')),
  started_at INTEGER, finished_at INTEGER, error TEXT,
  PRIMARY KEY (job_key, fire_at)
)

presence_events(id INTEGER PRIMARY KEY, side TEXT NOT NULL, timestamp INTEGER NOT NULL, present INTEGER NOT NULL)
  -- written only on change; index (side, timestamp); prune rows older than 90 days at startup

autopilot_config(side TEXT PRIMARY KEY, enabled INTEGER NOT NULL, profile TEXT NOT NULL, params TEXT NOT NULL)  -- params: JSON, Zod-validated

autopilot_decisions(
  id INTEGER PRIMARY KEY, side TEXT NOT NULL, decided_at INTEGER NOT NULL,
  baseline_f INTEGER NOT NULL, device_target_f INTEGER NOT NULL, device_current_f INTEGER, phase_offset_f INTEGER NOT NULL, reactive_offset_f INTEGER NOT NULL, pre_wake_offset_f INTEGER NOT NULL, offset_f INTEGER NOT NULL, new_target_f INTEGER,
  kind TEXT NOT NULL, reason TEXT NOT NULL, applied INTEGER NOT NULL, error TEXT,
  inputs TEXT NOT NULL                    -- JSON snapshot used for replay and tuning
)  -- index (side, decided_at); prune after 180 days
```

Notes: the schedule temperature map uses `HH:mm` string keys today (`z.record(TimeSchema, TemperatureSchema)`), hence the child table. The `settings` row must accept "time zone not set" if the old code allowed it (it checks `timeZone === null`); read `server/src/db/settings.ts` to see how the old default behaves and mirror it exactly.

---

## 10. Testing strategy and acceptance gates

| Layer | Tool | What must be covered |
|---|---|---|
| Pure logic | Vitest | schedule helpers, planner, `decide()`, temperature conversion, Franken parsing, config validation |
| Data | Vitest + in-memory SQLite | migrations on empty and real snapshot, legacy import, repositories, two-connection concurrency |
| Driver | Vitest + fake Unix socket | timeouts, reconnect, framing |
| API | Vitest + `app.request()` and `createCaller` | every procedure; auth matrix; Internal REST contract tests using the exact bodies from 2.2 |
| Python | `unittest` (existing) | P6 patches; CI matrix 3.9/3.10 |
| UI | Testing Library + Playwright | parity checklist flows; accessibility checks (axe) in Playwright |
| Scripts | shellcheck + bats | firewall generation idempotence, token script |
| Hardware | manual, checklist | P3 gate, P10 rehearsal and soak |

Rules:
- Every bug fixed during the rebuild gets a test that fails before the fix.
- Every safety guard (6.7, auth, firewall revert, migration failure path) is deliberately broken once and the specific test is seen failing.
- Fixtures from real Pods are the oracle for parsing. If the code and a fixture disagree, the fixture wins until you can show the fixture is wrong.
- Report what was observed separately from what was inferred in every PR description. When you cite a rate or a count, state the window and the denominator.

---

## 11. Risk register

| ID | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | Native SQLite binary does not install on the Pod | Medium / High | P0-3; `node:sqlite` fallback via `sqlite-proxy` |
| R2 | TS 7 and `typescript-eslint` incompatible | Medium / Medium | P0-1; run both compilers |
| R3 | Update path breaks for existing Pods (old `update.sh` runs first) | Medium / High | P10-1 to P10-3 on real data; additive DB rules; JSON kept |
| R4 | Scheduler rewrite changes timing in an edge case users rely on | Medium / High | Replay gate in P4; port every old test; DST tests; week-long soak |
| R5 | Firewall change locks the owner out of SSH/UI | Low / High | Dead-man switch (P9-2); test only with `--test`; keep the old scripts on a branch until the soak passes |
| R6 | Autopilot moves temperature in a way the sleeper dislikes | Medium / Medium | Off by default; bounded by `maxDeltaF`; manual override wins; replay before enabling; "Pause tonight" button; decision log |
| R7 | Heart-rate-based rule is noisy (HRV and breathing are unvalidated, README) | High / Low | Use own-night robust z-score and two consecutive buckets; replay tuning; conservative profile default |
| R8 | Python behavior changes unintentionally | Low / High | Only P6 edits; no algorithm files touched; Python tests; compare `vitals` output on a recorded input before and after |
| R9 | Pod still pulls and runs a zip from `main` as root (supply-chain exposure) | Known / High | Out of scope here. Mitigate by owning the fork repo, protecting `main`, and tagging releases. Revisit versioned, checksummed tarballs as a follow-up. |
| R10 | Zod 3→4 and tRPC/Drizzle major differences cause churn | Medium / Low | Migrate schemas once in P1-4 with the old-vs-new equivalence test |
| R11 | Upstream Sentry DSN or update URL left in | Medium / Medium | P0-8 grep acceptance; repeat the grep in CI |
| R12 | The 12-hour on-duration cap truncates long schedules | Unknown / Medium | P0-6, P4-6 |
| R13 | Only Pod 4 is testable; Pod 3 and 5 adapters are unverified | High / Medium | Findings file lists gaps; adapters fail loudly on unknown shapes rather than guessing |

---

## 12. Owner decisions

Resolved 2026-10-30:

| # | Question | Answer | Effect on the plan |
|---|---|---|---|
| 1 | Fork name and URL | Project name is **eightless**. Repo: `nullfox/eightless` (decided 2026-11-05; the placeholder below is replaced). | Use `OWNER/eightless` as a placeholder in exactly one shell variable (`scripts/install.sh`, `update.sh`) and one TS constant. Rename user-visible "Free Sleep" strings to "eightless" in P7 and P9-7. Keep systemd unit names, service names, `fs-*` shortcuts and `/persistent/free-sleep-data/` unchanged (rule 4.7; renaming them breaks the update path on existing Pods). |
| 2 | HTTP framework | **Hono** | D1 confirmed. |
| 3 | Pod models available | **Pod 4 only** | Fixtures and adapters are verified for Pod 4 only. Pod 3 and Pod 5 adapters are written from the existing code paths, flagged "unverified on hardware" in a code comment and in `docs/rebuild/P0-findings.md`, and fail loudly on a shape they do not recognize. Do not claim Pod 3 or 5 support in the README until someone tests them. |
| 4 | Live movement signal for Autopilot | **No, for now** | Tier 1 ships on presence + heart rate only. Out of scope; revisit after the replay tool (P8-8) shows what the current signals miss. |
| 5 | Public demo site | **No** | Out of scope. Delete `build:demo`, MSW and `app/src/mocks` as part of P7-9. |
| 6 | Autopilot event tags (alcohol, late meal, hard workout, stress) | **No** | Out of scope. |
| 7 | Sex and age as Autopilot inputs | **No** | Out of scope. |

Still open (defaults apply):
- Alarm tap gestures (snooze/dismiss, a TODO today): default stay skipped.
- Retention: 180 days for `autopilot_decisions`, 90 days for `presence_events`.

---

## 13. Appendix: where each old file goes

| Old | New |
|---|---|
| `server/src/server.ts` | `server/src/main.ts` (wiring only) + `http/` |
| `server/src/config.ts` | `server/src/config.ts` (env) + `driver/adapters/` (socket path) |
| `server/src/db/*Schema.ts`, `app/src/api/*Schema.ts` | `shared/src/schemas/*` |
| `server/src/db/{settings,schedules,services,memoryDB}.ts` | `db/` repositories; presence/alarm runtime state in `scheduling/` and `autopilot/` memory |
| `server/src/db/prisma*.ts`, `prisma/` | `db/schema.ts`, `server/drizzle/` |
| `server/src/db/load*Records.ts`, `loadVitals.ts` | `db/metrics.ts` with Zod-validated rows |
| `server/src/8sleep/{frankenServer,unixSocketServer,messageStream,sequentialQueue,promises}.ts` | `driver/franken/connection.ts` etc. |
| `server/src/8sleep/{deviceApi,loadDeviceStatus}.ts` | `driver/franken/protocol.ts`, `driver/adapters/` |
| `server/src/8sleep/frankenMonitor.ts` | `driver/monitor.ts` + `autopilot/`-independent `gestures.ts` |
| `server/src/8sleep/wifiSignalStrength.ts` | `system/wifi.ts` |
| `server/src/jobs/*Scheduler.ts`, `jobScheduler.ts`, `scheduleTiming.ts`, `utils.ts` | `scheduling/` (planner, runner, kinds) and `shared/` (pure helpers) |
| `server/src/jobs/{executePython,analyzeSleep,calibrateSensors}.ts` | `python/` |
| `server/src/jobs/{reboot,update}.ts` | `system/` |
| `server/src/jobs/isSystemDateValid.ts` | `scheduling/clock.ts` |
| `server/src/routes/**` | `trpc/*` routers + `http/internalRest.ts` |
| `server/src/serverStatus.ts` + `routes/serverStatus` | `system/health.ts` |
| `server/src/{instrument,setupSentryTags,logger}.ts` | `system/sentry.ts`, `system/logger.ts` |
| `app/src/api/*.ts` (Axios hooks) | tRPC hooks via `app/src/lib/trpc.ts` |
| `app/src/state/appStore.tsx` | small Zustand store for side selection and updating flag |
| `app/src/components/*`, `pages/*` (MUI) | `app/src/components/ui/*` (shadcn) + feature folders |
| `app/src/mocks/*` (MSW) | deleted (no demo site) |
| `tests/scheduling.test.mjs` | `shared` and `server` Vitest suites |
| `scripts/install.sh`, `update.sh`, `update_service.sh`, `reset_db.sh`, `reset.sh`, `debug.sh` | updated per P9 |
| `scripts/block_internet_access.sh`, `unblock_internet_access.sh` | rewritten per P9-1 |
| `biometrics/**` | unchanged except P6 |

---

## 14. Definition of done for the whole project

- [ ] Fresh Pod install and update-from-old-release both succeed on real hardware; rollback rehearsed.
- [ ] One week soak passed with every scheduled event accounted for in `job_runs`.
- [ ] No `prisma`, `lowdb`, `node-schedule`, `chokidar`, `moment`, `axios`, `@mui/*`, `lodash` in any `package.json`.
- [ ] `grep` for upstream URLs and Sentry DSNs is clean.
- [ ] CI green: lint, format, typecheck, unit, Python matrix, build + dirty-tree, Playwright, shellcheck.
- [ ] Autopilot ships off by default with all 6.7 safety tests present and each guard seen failing once.
- [ ] README lets a new engineer run the full dev loop with no hardware.
