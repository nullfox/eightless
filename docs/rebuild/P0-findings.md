# P0 findings

Started 2026-11-02 on branch `rebuild`. Dev machine: macOS arm64, Node 24.19.0, npm 11.17.0, Python 3.9.6.

| Task | Status |
|---|---|
| P0-1 Toolchain compatibility | Done (dev machine) |
| P0-2 Pod access and inventory | Partly done on a Pod 4 (2026-11-10), below |
| P0-3 SQLite driver spike | Done: better-sqlite3 fails on a Pod 4; D3 is now node:sqlite (below) |
| P0-4 Firewall capability | iptables path applied, tested and confirmed on a Pod 4 (below) |
| P0-5 Franken fixtures | **Blocked: needs a Pod** |
| P0-6 12-hour duration cap | **Blocked: needs a Pod** |
| P0-7 Real DB snapshots | **Blocked: needs a Pod** |
| P0-8 Fork identity | Done |
| P0-9 Baseline tests | Done: everything passes |
| P0-10 RAW record inventory | **Blocked: needs a Pod** |

Gate P0 is not passed: D11 needs Pod access (D3 is decided, below).

---

## P0-1 Toolchain compatibility

**Observed:** `typescript-eslint` 8.72.1 and `@typescript-eslint/typescript-estree` both declare `typescript: >=4.8.4 <6.1.0`. Installing TS 7.0.2 next to it fails with `ERESOLVE`. Forcing the install with `--legacy-peer-deps` installs, but ESLint then throws at runtime: `Error: typescript-eslint does not support TS 7.0` (upstream issue #10940 tracks support for TS 7.1+). TS 7.0 does not ship a JS compiler API.

**Decision:** run both compilers side by side.

```json
"typescript": "npm:@typescript/typescript6@^6.0.2",
"@typescript/native": "npm:typescript@^7.0.2",
"typescript-eslint": "^8.72.1",
"eslint": "^10.14.0"
```

- `npx tsc` runs TS 7.0.2 (a native binary behind a JS shim). This is the typecheck and build compiler.
- `require('typescript')` resolves to 6.0.3, which is what typescript-eslint loads. `npx tsc6` is also available.
- `@typescript/typescript6` was checked with `npm view`: version 6.0.2, bin `tsc6`.
- Checked in a scratch project: tsc 7 typechecked a file using zod 4, a tRPC router and a Drizzle table, and caught a deliberate type error. ESLint with `strictTypeChecked`, `stylisticTypeChecked` and `projectService: true` reported a deliberate floating promise.
- Revisit when typescript-eslint supports TS 7.1.

**Other findings**
- **`skipLibCheck: true` is required.** Without it, tRPC's types fail (`Cannot find name 'AsyncDisposable'`) and so do Drizzle's bundled gel driver types (`Cannot find module 'gel'`).
- Vitest 5.1.0 ran a trivial test. Importing `.ts` paths needs `allowImportingTsExtensions` (with `noEmit`) or a bundler resolution setup. Settle this in P1-2.
- Versions moved since the plan was written (2026-10-30 → 2026-11-02): hono 4.13.16, `@hono/node-server` 2.1.6, `@trpc/*` 11.23.0, vitest 5.1.0, `@vitejs/plugin-react` 6.2.1, tailwind 4.3.4, `@tanstack/react-query` 5.105.3, better-sqlite3 13.0.3, tsdown 0.23.4, esbuild 0.28.2, recharts 3.10.1. Pin exact versions in P1-1.

## P0-3 SQLite driver: evidence so far (dev machine only)

**Observed on the dev machine, not on a Pod:**
- `better-sqlite3` 13.0.3 has no install script. It ships prebuilt binaries inside the package, including `linux-arm64` and `linuxmusl-arm64`, and loads the right one at runtime. That removes the "native build on the Pod" failure mode in R1. It does not prove the glibc on the Pod is new enough. P0-2's `ldd --version` answers that.
- `node:sqlite` on Node 24.19.0 printed no `ExperimentalWarning` (checked with a `process.on('warning')` listener). The Pod's Volta pin is 24.11.0. **Verify** the warning and stability level there.
- npm 11 blocks dependency install scripts by default (`npm warn allow-scripts`). Today this skips `prisma`'s preinstall and `fsevents`. If the Pod's npm is 11, any dependency that needs an install script has to be approved explicitly. better-sqlite3 13 does not need one.

D3 is still open. It needs the on-Pod install plus the concurrent-write test with the Python streamer running.

## P0-8 Fork identity

The repo is `nullfox/eightless` (owner's decision, 2026-11-05; it was the placeholder `OWNER/eightless`). It lives in one TS constant (`GITHUB_REPO` in `shared/src/constants.ts`) and one variable per script (`GITHUB_REPO` in `scripts/install.sh` and `scripts/update.sh`). `update.sh` runs on the Pod and fetches `install.sh` over curl, so the two scripts cannot share a file.

Changes:
- **Sentry DSNs come from the environment. With none set, Sentry is disabled.**
  - Server: `SENTRY_DSN`, checked inside `initSentry()`. No DSN means no `Sentry.init`, including when the UI toggle is turned on.
  - App: `VITE_SENTRY_DSN` at build time.
  - Python: `SENTRY_DSN` in `biometrics/get_logger.py`. This edit is outside P6's list of allowed Python changes. P0-8's acceptance grep needs it, because the Python DSN was not in the plan's list of upstream references. Behavior: with no DSN it skips both the init and the `/api/services` check. With a DSN set, the old behavior is unchanged, including "enable Sentry if the check fails". Checked by patching `_is_sentry_enabled` and `sentry_sdk.init`.
- Update check, docs link and issues link in the app point to `GITHUB_REPO`.
- Removed the PayPal and Discord components from Settings (`Donate.tsx`, `DiscordLink.tsx` and their images). Changed the update-failed message from "Reach out on Discord" to "Run fs-debug on the Pod". Removed the Discord and donation sections from `README.md`. `INSTALLATION.md` now uses the fork install URL and says to open an issue.
- Rebuilt `server/dist` and `server/public`.

**Acceptance:** `grep -rniE "throwaway31265|ingest.us.sentry.io|paypal" . --exclude-dir=node_modules --exclude-dir=.git` matches only `docs/rebuild/HANDOFF.md`, which mentions upstream deliberately.

**Left for P9-7 (upstream content that the grep does not cover):** the README's demo-site link, ChatGPT support bot link and "Supporters / Sentry.io" section; `CONTRIBUTING.md` (upstream's policy); Discord URLs in source comments in `server/src/8sleep/loadDeviceStatus.ts` (they cite where a Pod 5 guess came from, so they stay as provenance). The Vite Sentry plugin (`org: 'free-sleep'`) and `sentry-cli --org free-sleep` still name upstream's Sentry org. Without an auth token they upload nothing. P1-9 removes them.

## P0-9 Baseline tests (before any rebuild code)

All pass on the dev machine with the tree at `e517213`:

| Check | Result |
|---|---|
| `server`: `npx tsc --noEmit` | pass |
| `server`: `npm run lint` | pass |
| `app`: `npx tsc -b` | pass |
| `app`: `npm run lint` | pass |
| `node --test tests/scheduling.test.mjs` | 4/4 pass |
| `python -m unittest discover -s biometrics/tests` (3.9.6, cbor2 5.6.5) | 34 pass |
| `python -m unittest discover -s scripts/tests` | 23 pass |

No failures existed before the rebuild started.

**Build reproducibility (observed):**
- `server`: `npm run build:pr` reproduces the committed `server/dist` byte for byte.
- `app`: `npm run build` (prod) reproduces the committed `server/public` byte for byte. **`npm run build:pr`, which is what CI runs, does not.** It changes `server/public/index.js` (about 180 lines), so CI's dirty-tree check fails on any PR whose committed UI was built with `build`. This was already true before the rebuild. P1-6 replaces the CI workflow and should build exactly what gets committed.
- The prod app build runs `@sentry/vite-plugin`, which by default sends telemetry to Sentry. Running the build during this check sent that telemetry once. P1-9 removes the plugin.

---

## Decisions and deviations recorded during P1

Decision-table rows updated in `HANDOFF.md`: TypeScript, Build (server), Dev TS runner, D5.

- **Legacy code moved aside.** The old server and app live in `server/legacy/` and `app/legacy/`, unchanged except for paths, and still build the committed `server/dist/*.js` and `server/public/`. They are outside the new lint, format and typecheck configs. `server/src/serverInfo.json` keeps its path (Python, the scripts and the update check read it there); the legacy server reaches it through a symlink. Deleted at P5-12 and P7-9.
- **`allowImportingTsExtensions`** is on in the base config: imports name `.ts` files, so Node can run the sources and nothing emits through `tsc`.
- **`consistent-type-definitions` prefers `type`**, matching the plan's type sketches and the union-heavy modelling.
- **jsx-a11y:** `eslint-plugin-jsx-a11y` has no release since 2024 and does not support ESLint 10. The app uses the maintained fork `eslint-plugin-jsx-a11y-x` 0.2.0 (es-tooling).
- **Legacy-equivalence test** loads the old schemas on Zod 3 through `zod/v3` (shipped inside Zod 4) and rejects any that load on Zod 4. It found one porting error (the `power` object is not strict in the old schema). It ran on synthetic fixtures built from the old defaults; rerun it with the P0-7 snapshots once they exist.
- **New app builds to `app/dist`** until P7-1, because `server/public` still holds the legacy UI.
- **Sentry modules exist but are not called at startup** yet: the toggle comes from the database (P2) and `services.get` (P5).
- **CI** was run job by job from a clean clone, not on GitHub: there is no fork repo yet and `origin` is upstream, so nothing was pushed. Legacy lint/build jobs were dropped.
- **Upstream latent issues noticed, not fixed** (both belong to later tasks):
  - `sleepRecordSchema` uses `.datetime()`, which rejects UTC offsets, but the old loader returns offset timestamps, so a sleep-record update echoing the API's values likely fails validation. Unverified against a running server; P2-7 / P5-3.
  - `timeZone` defaults to `'UTC'` and the schema rejects `null`, so the old `timeZone === null` guards can never fire. Relevant to P2-5 and planner rule 7.2 ("time zone not set").
  - `vitalsRecordSchema` bounds heart rate to 30–90 bpm; it is only used as a type today, but if P2-7 validates vitals rows with it, readings above 90 would be reported invalid.

---

## Findings and decisions recorded during P2

Built on `better-sqlite3` (D3's default) while D3 waits for the on-Pod spike.

- **better-sqlite3 needs glibc ≥ 2.34 on the Pod.** Observed: its `prebuilds/linux-arm64.node` references `GLIBC_2.34` (highest symbol version). Node 24 itself only needs 2.28, so a Pod can run Node and still fail to load the driver. P0-2's `ldd --version` decides; below 2.34, D3 goes to the fallback.
- **No compiler needed.** The package sets `gypfile: false` and picks a bundled binary at runtime (`lib/binding.js`); npm 11's "install: node-gyp rebuild" warning is inferred from `binding.gyp` and does not run.
- **Fallback cost, corrected.** Drizzle 0.45 has no `node:sqlite` adapter, only the async `sqlite-proxy`. The repositories are synchronous like better-sqlite3, so moving to an async driver changes `db/connection.ts`, the repositories and their callers, not only the connection module (an earlier summary said otherwise).
- **D5 checked.** In a clean clone, `npm ci --omit=dev --workspace @free-sleep/server` installed 10 packages (better-sqlite3 plus a few prod dependencies of the other linked workspaces, such as `zod` and `@trpc/*`), and the committed bundle started and answered tRPC with only those. Not minimal, but harmless.
- **Migrations folder** is read from `server/drizzle/` in place (it ships in the repo zip), not copied into `dist/` as rule 4.5 suggested.
- **Oracle for "matches Prisma".** Until real snapshots exist (P0-7), `server/test/fixtures/prisma-baseline.sql` is a dump of a database made by the legacy `prisma migrate deploy`, with rows in `biometrics/db.py`'s formats. Against it: fresh-file `sqlite_master` text is identical; `drizzle-kit pull` matches the declared schema for all three tables; migrating leaves rows, `_prisma_migrations` and schema unchanged.
- **Tables deferred to their consumers:** `service_health` (P5-5/P6-2), `job_runs` (P4-2), `presence_events` (P5-6), `autopilot_*` (P8). Nothing ships before P10, so they are still new-table migrations when added.
- **Legacy import validates with the shared schemas**, which are proven equal to the legacy ones (P1-4). If they diverge, `importLegacyJson.ts` needs its own copies; its round-trip test against `test/fixtures/lowdb/` would fail first.
- **Python gate** was run by hand: the real `insert_vitals`, `insert_sleep_records` and `insert_movement_df` against a fresh and a migrated-Prisma database, read back as valid by the new repository. `biometrics/get_logger.py` hard-codes `/Users/ds/...` as the macOS data path, so the harness patched `sqlite3.connect` and the log file handler rather than editing biometrics. Worth turning into a CI contract test once P6 touches the Python side.
- **Still to rehearse with real data (P0-7):** the import round trip and the migration on a Pod's actual `free-sleep.db` and JSON files.

---

## Findings and decisions recorded during P3

**P3-1 call-site map.** Every hardware call in the old server and its replacement:

| Old call site | Old command(s) | New |
|---|---|---|
| `updateDeviceStatus` `isOn` | `LEFT/RIGHT_TEMP_DURATION` 43200 / 0 | `PodDriver.setPower` via `DeviceService.updateSide` |
| `updateDeviceStatus` `targetTemperatureF` | `TEMP_LEVEL_LEFT/RIGHT` | `setTargetTemperature` via `updateSide` |
| `updateDeviceStatus` `secondsRemaining` | `LEFT/RIGHT_TEMP_DURATION` n | `setRemainingSeconds` via `updateSide` |
| `updateDeviceStatus` `isAlarmVibrating: false` | `ALARM_CLEAR` | `clearAlarm` (vibrating flag: P4-5 alarm port) |
| `updateDeviceStatus` `isPriming` | `PRIME` | `prime` |
| `updateDeviceStatus` `settings` | `SET_SETTINGS` (CBOR) | `setHubSettings` |
| `executeAlarm` | `ALARM_LEFT/RIGHT` (CBOR) | `setAlarm` (min-10 s duration, away/off checks: P4-5) |
| `routes/execute` | any command | `rawCommand` (`device.rawCommand`, protected, P5) |
| `getDeviceStatus` (routes, monitor, alarm, Sentry tags) | `DEVICE_STATUS` | `getStatus` |

**Behavior changes, all deliberate:**
- A target that is not an integer 55-110 °F, non-positive seconds, or an alarm intensity outside 1-100 is rejected before anything reaches dac.sock. The old server would send, e.g., level 104 for a double-tap at 110 °F. A tap past a limit now does nothing; fractional tap amounts round the new target to whole °F.
- `secondsRemaining: 0` was a silent no-op in the old `updateDeviceStatus`; the driver now rejects it (turning a side off is `setPower(side, false)`).
- Gestures fire only when a counter changes from a known previous value, so a first poll or a counter that reappears cannot change the temperature by itself.
- The connection's state changes to `connecting` as soon as a timed-out socket is dropped, not when Node later emits `close`.

**Plan correction.** P3-2's property "level -> °F -> level within 1 level" cannot hold: one °F spans about 3.6 levels, so the drift is up to 2 (asserted). °F -> level -> °F is exact for every integer °F, which is what the API relies on.

**Unverified until a Pod is available (P3 gate, P0-5):**
- Every Franken fixture is synthetic (`server/test/fixtures/franken/synthetic/`); quoting of `sensorLabel` and `settings` is a guess.
- Whether Franken ever sends unsolicited frames (ported behavior hands them to the next request).
- What the set commands reply (ignored, as before). `FRANKEN_RECORD_FILE=<path>` records real pairs for fixtures.
- Pod 3 and Pod 5 model rules.

**Rehearsed without hardware:** the bundle in prod mode against a standalone fake Franken on a temp dac.sock polled status, detected a double-tap and sent `TEMP_LEVEL_LEFT 96`.

---

## Findings and decisions recorded during P4

**Old scheduler behavior, observed by running node-schedule from `server/legacy`** (not inferred):

| Case | Old | New |
|---|---|---|
| 02:30 on the spring-forward night | did not fire that day | fires at 03:00 (plan 7.2) |
| 01:30 on the fall-back night | fired twice | fires once, first occurrence (plan 7.2) |
| priming at 00:xx, reboot at hour -1 | never fired (`nextInvocationDate` null) | **kept: no reboot**, rather than a new 23:xx reboot the night before |
| clock gate | year ≥ 2025, gave up after 20 tries × 5 s | year ≥ 2025, checked every tick |

**Daily reboot, kept, with data to judge it (owner's decision, 2026-11-05):** upstream added it in 2025-02 "to keep it running smoothly" with no named problem. `system_samples` (migration 0005) records every 10 minutes and just before each scheduled reboot: boot id, uptime, MemAvailable, server RSS, 1-minute load, free disk on the data folder, Franken reconnects and failed status reads (both since the server started). Kept 90 days. Status shows "Since boot"; history via `system.samples` or `GET /api/internal/samples` over SSH. To decide: within each boot, does memory, reconnects or failed reads worsen with uptime? In the P10 soak, run one Pod with the reboot off for two weeks or more.

**Old behavior read from the code and kept:**
- Reboot and calibration are only scheduled when daily priming is on (the plan described reboot as depending on `rebootDaily` alone).
- Temperature steps run whenever the side is not away, with or without the power schedule.
- **Upstream bug, fixed by the owner's decision (2026-11-05):** moving tonight's alarm *earlier* rang at the new time *and* the scheduled time, because the scheduled alarm was skipped only while the override was unexpired (new time + 2 minutes). The planner now also skips the scheduled alarm on the moved alarm's date. Evidence was the code only; no user report.
- `alarm.duration` is seconds (10-180 in the UI; vibration lasts at least 10 s). `alarmTemperature` is stored but never used by the old server; P8's pre-wake rule mentions it.

**New behavior the plan asked for:** `scheduleOverrides.temperatureSchedules.disabled` pauses steps until `expiresAt`. The old server never read it and nothing writes it today.

**Runner deviations from plan 7.3 (reasoned):**
- The cursor (`kv_meta.scheduler_not_before`) moves only on first start and on edits. Advancing it every tick would put a failed state event below it and end its retries; the ledger prevents re-runs.
- After downtime, superseded state events are resolved in time order, not "power then temperature", so an older step cannot override a newer power-on temperature.
- P4-4's example (step 22:10, saved 22:35) is already outside the 20-minute grace; the test uses 22:20 so it fails without the edit rule.
- P4-7 health is per-kind state on the runner (`health()`) plus the `job_runs` ledger; persisting to `service_health` waits for that table.
- `job_runs.status` adds `skipped` and `superseded`.

**Python jobs (most of P6-2)** are implemented here because the analysis and calibration jobs need them: `execFile` with fixed argv, 10-minute timeout, single flight, 4 KB stderr tail. Reporting to `service_health` and the Python-side P6 items remain.

**P4-6 (12-hour cap) is not done:** it depends on P0-6 on hardware. Until then a power-on still sends 43200 s, as before, so a schedule longer than 12 hours may turn off early, as it may today.

**Gate:** 8-day replay across fall back passes (see the commit). Rehearsed on real time with the bundle against a fake Franken.

---

## Findings and decisions recorded during P5, P6, P8 and P9

**P5 (API)**
- The bundle stopped starting once Sentry's server SDK was bundled: a bundled module declares `createRequire`, colliding with the esbuild banner. Fixed; CI's build job now starts `dist/server.mjs` and requires `/api/health`, because every test runs the sources.
- Internal REST v1 is documented in `server/INTERNAL_API.md` with contract tests per caller. New: `GET /api/internal/context` (P6-1) and `POST /api/internal/token` (`fs-token`), both loopback only. `POST /api/services` is now loopback only (the new UI uses tRPC).
- Presence is restored from `presence_events` at start. The old in-memory value reset to "absent" on every restart, and Python only posts on change, so the old server reported "absent" until the next transition.
- `metrics.summary` (8.1) is not built; the morning brief (P8-11) covers its only consumer.
- `services.enableBiometrics` runs `sudo /bin/sh /home/dac/free-sleep/scripts/enable_biometrics.sh` detached (sudoers line kept). The old UI only told users to run it over SSH; unverified on hardware.
- Health on a laptop reads `degraded`: no `nmcli`, so Wi-Fi is unknown (reported as 0, as the old server did).

**P6 (Python seam)**
- `biometrics/` no longer reads LowDB files or `serverInfo.json`; it calls `/api/internal/context`. Until this lands on a Pod, `service_health.is_biometrics_enabled` reads the frozen `servicesDB.json` copy, so a biometrics toggle in the new server would not reach Python.
- `biometrics/get_logger.py` still hard-codes `/Users/ds/...` as its macOS dev data path (outside P6's allowed edits).

**P8 (Autopilot)**
- Every number in `PROFILE_PARAMETERS` is the plan's untuned starting point. P8-1 (watching a real night for vitals cadence and latency) needs a Pod.
- Safety review: `docs/rebuild/autopilot-safety.md`. The clock-gate test first passed with the gate removed; fixed.
- `alarmTemperature` is used only as Autopilot's pre-wake ceiling; the alarm job itself still does not set a temperature (as before).

**P9 (scripts), from its off-device work**
- iptables path uses two chains (`FREESLEEP_IN`, `FREESLEEP_OUT`) instead of one: one chain cannot use `-s` inbound and `-d` outbound, and `-i` is invalid in a chain jumped to from OUTPUT.
- New allowances: 169.254/16, fc00::/7 (was fd00::/8), ff02::/16 for IPv6 neighbour discovery.
- install.sh had a latent bug: the fork's zip unpacks to `eightless-main`, not `free-sleep-main`.
- **Migration hazard, handled by the owner's decision (2026-11-05):** rules left by the old block script (straight in INPUT/OUTPUT, ending in a DROP, saved to /etc/iptables) kept blocking after our unblock, and boot may restore them, so update.sh's download would fail. Unblock now detects them (a DROP in a built-in chain, live or saved), flushes every chain as the old unblock did (IPv4 nat too) and moves their saved files to `/persistent/free-sleep-data/firewall-legacy-backup/`. Script tests only; whether the Pod's boot restores /etc/iptables is still for P0-2.
- P0-2 must check: which units load the saved firewall files at boot, whether `/persistent` is mounted early enough, that `/run` is cleared on boot, whether logind kills the `--test` timer when SSH closes, the Pod's `sh` (bash or busybox), and `npm ci --workspace` under the Pod's npm.

---

## P7 decisions

- **No shadcn/ui (owner, 2026-11-05).** The scaffold first used shadcn/ui; it was removed with everything it brought (its CLI-generated files, the `shadcn` and `cn` packages, its stylesheet, `tw-animate-css`, the Geist font, `components.json`; 162 packages left the install). `app/src/components/ui/` now holds our own components with the same file and export names, so the pages did not change. Radix primitives remain only where behavior is hard (dialog, alert dialog, select, tabs, switch, slider, toggle group, accordion). Theme tokens are ours (`app/src/index.css`), dark first, with a system font stack (nothing to download on an offline Pod).
- **Accessibility, observed with axe in Playwright** (all five pages, dark and light): fixed unnamed slider thumbs (the name now goes on each focusable thumb), low-contrast muted text in light mode, and day tabs whose name did not contain their visible text. Every control is at least 44 px (shadcn's slider thumb hit area was 28 px). Guard check: removing the thumb name failed the Autopilot e2e test; the page-level axe tests alone did not catch it because that slider only renders with Autopilot on, so the Autopilot test now runs axe too.
- **Dev proxy and auth:** behind the Vite proxy every request reaches the server from loopback, which is always allowed, so the token prompt never appears in `npm run dev`. The e2e test loads the built app from the server's LAN address to cover it.
- **Recharts** is used for charts without the planned mid-range-phone performance check (needs a device).
- **Parity checklists** (P7-2): `docs/rebuild/parity/control-schedule.md`, `docs/rebuild/parity/data-settings-status.md`. Signed off by the owner on 2026-11-05, change by change; every deliberate change was kept except the −/+ buttons, which went back to the old 2 s batching. Then P5-12 and P7-9: `server/legacy` and `app/legacy` (204 tracked files) were deleted. The old Zod 3 schemas the equivalence test runs against were kept in `shared/test/legacy/`, and the lint/format ignore was narrowed from `**/legacy/` to that folder, which also brings `server/src/db/legacy/` (the LowDB importer) back under lint and Prettier; both passed unchanged.

## Redesign (owner's Claude Design project, direction 1c)

- **Chosen by the owner (2026-11-05):** the 1c "color-led" direction with the ruler instead of the dial, presets (Cool 62°, Neutral 80°, Warm 95°), "my side of the bed", Status inside Settings (four tabs), the logo and a launch splash. Built from a local render of the prototype, because a dialog in the Claude Design page blocked its screenshot tool.
- **Dark only**, as the design is. The light theme and its axe runs are gone.
- **"My side of the bed"** is a Pod setting (`settings.mySide`, migration 0006, default left), not per phone; it replaced the per-phone remembered side added earlier the same day. The P1-4 equivalence test compares outputs without that one added field.
- **Fonts** are bundled (fontsource, latin only); the design loaded them from Google Fonts, which an offline Pod cannot reach. Icons stay lucide (the design used Material Symbols).
- **Kept from the parity sign-off over the design:** the −/+ 2 s batching, Status refreshing every 10 s, the long hint texts, alarm intensity as a 1-100 % slider (the design stepped by 10).
- **Fixed from the design:** the Schedule step rows drew the − button over the time.
- **Changed for accessibility (axe):** day and night buttons are named by their visible abbreviation first; the scrolling log takes keyboard focus; on phones below about 375 px the seven day pills are narrower than 44 px.
- **Not verified:** how iOS Safari opens the hidden time inputs on the Schedule tiles; contrast under the Temperature screen's blurred glow was worked out by hand (axe cannot measure it).

---

## First install on a Pod 4 (2026-11-10)

Installed `eightless/main` @ 05074e7 with `INSTALL_ZIP` (the repository was private).

**Observed on the Pod:**
- glibc 2.35 (`/lib64/libc.so.6` prints it; the Pod has no `ldd` or `getconf`).
- Its libstdc++ lacks `GLIBCXX_3.4.29`, which better-sqlite3 13.0.3's prebuilt `linux-arm64.node` needs (built with GCC 11), so the server could not load the driver. The glibc check in INSTALLATION.md passed and did not catch this.
- Volta's Node 24.11.0 with npm 11.6.1. Unlike npm 11.17 on the dev machine, it runs install scripts, including the implicit `node-gyp rebuild` npm adds for a package with a `binding.gyp`. That build failed: the Pod's Python 3.10 lacks `filecmp`.
- `frank` uses `/deviceinfo/dac.sock`. After the first install it did not connect to the server's socket until `systemctl restart frank`.
- Real hardware status parsed correctly: water level, priming, both sides' temperatures and the Pod 4 cover and hub. A side reports a new target a moment after accepting it; the app showed the old target in between (fixed in the app: it keeps the picked target until the Pod reports it).
- Setting a side on took the full 12 h duration (`secondsRemaining` 43129 a minute later).
- The Pod's left and right are as seen from the foot of the bed: its "left" is the right-hand side of someone lying in the bed.
- `block_internet_access.sh --test 120` then `--confirm` (iptables) kept SSH and the web app reachable; NTP synchronised behind it. Not checked: that the rules came back by themselves after the next power cycle (enable_biometrics.sh re-applied them before anyone looked).
- `enable_biometrics.sh` installed the venv and packages and started the streamer; presence and vitals arrived for the occupied side. Calibration ran as root and wrote the baselines `0600`, which the server's sleep analysis (as `dac`) cannot read (fixed: `save_baseline` writes `0644`).

**D3 decided: node:sqlite.** The server now uses Node's built-in `node:sqlite` through Drizzle 1.0 (`drizzle-orm/node-sqlite`, 1.0.0-rc.5), so it has no runtime dependencies and nothing native to load. The repositories stay synchronous. Two consequences:
- `drizzle-kit up` converted `server/drizzle/` to 1.0's folder-per-migration layout; the SQL is byte-identical. On first start, Drizzle 1.0 upgrades a 0.45 `__drizzle_migrations` table by matching each row to a migration by timestamp (hash as tiebreaker) and fills in its name; nothing runs again. `server/test/fixtures/drizzle-045-database.sql` covers this. A row it cannot match stops the start with an error instead of re-running anything.
- A repository called inside a transaction must get the transaction (`tx`), so its own `transaction()` becomes a savepoint; better-sqlite3 did this for nested calls on the database, node:sqlite issues a second BEGIN.
- `drizzle-kit generate` under 1.0 currently emits a migration that rebuilds nine tables although the schema is unchanged: 0.45 wrote CHECK constraints with table-qualified columns (`"autopilot_config"."side"`), 1.0 writes them unqualified, and the rendered SQL differs. That migration was discarded. The next real schema change must have its generated SQL reviewed and these rebuilds removed, or a snapshot-only migration (`drizzle-kit generate --custom`) added first.
