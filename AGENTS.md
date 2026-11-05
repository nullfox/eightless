# eightless (Free Sleep rebuild) Agent Notes

## What This Repo Is
- eightless is a local controller for 8 Sleep Pods, rebuilt from Free Sleep. The server runs on the Pod's embedded Linux system; the app is a phone-first web UI the server serves.
- The Pod hardware is controlled through a Unix socket, `dac.sock` ("Franken"). The server listens on it; the Pod's Franken process connects.
- Persistent data lives under `/persistent/free-sleep-data/` on the Pod (`free-sleep.db`, `logs/`, `dac_sock_path.txt`, old `lowdb/*.json` kept for rollback). Paths, service names and `fs-*` shortcuts keep their Free Sleep names on purpose (existing Pods update through the old `update.sh`).
- The rebuild plan, its decisions and findings: `docs/rebuild/HANDOFF.md`, `docs/rebuild/P0-findings.md`, `docs/rebuild/autopilot-safety.md`.

## Layout
- `shared/`: Zod schemas and pure helpers used by server and app (`@free-sleep/shared`).
- `server/`: Hono + tRPC, SQLite via Drizzle (better-sqlite3), bundled to `server/dist/server.mjs` (committed). See `server/README_SERVER.md`.
- `app/`: React 19 + Tailwind 4 with our own components on Radix primitives (no shadcn/ui, by the owner's decision), built into `server/public/` (committed). See `app/README_APP.md`.
- `biometrics/`: Python stream processing, sleep detection, vitals; writes metrics rows into SQLite. Node owns the schema.
- `scripts/`: Pod install/update/reset/firewall/service helpers (run as root or via sudo on Yocto).
- The old Express/MUI code was deleted after the owner's parity sign-off (2026-11-05); it is upstream commit `e517213` (`server/src`, `app/src`). Its Zod 3 schemas stay in `shared/test/legacy/` as the reference for the equivalence test.

## Common Commands
- Everything: `npm ci`, then `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`
- Dev loop without a Pod: `npm run dev` (server with `FakeDriver` on :3000, app on :5173)
- App against a real Pod: `VITE_POD_IP=<pod-ip> npm run dev -w @free-sleep/app`
- New migration: in `server/`, `npx drizzle-kit generate --name <change>` (never regenerate `0000_baseline.sql`)
- Python: `python -m unittest discover -s biometrics/tests` and `-s scripts/tests`
- Autopilot replay on a copy of a Pod database: `node server/src/autopilot/replay.ts <db> <from> <to> [side] [profile]`

## Runtime Notes
- `server/src/config.ts` validates env (`ENV`, `DATA_FOLDER`, optional `SENTRY_DSN`, `ALLOWED_ORIGIN`, `FRANKEN_RECORD_FILE`); the Pod gets it from `server/.env.pod` via `npm start`.
- `server/src/main.ts` is wiring only and the only place that chooses `FakeDriver` (ENV=local) or the Franken driver.
- Migrations and the one-time LowDB import run at start (`db/initialize.ts`). A failed import keeps the web server up, stops scheduling and Autopilot, and shows a banner.
- Python and the shell scripts use Internal REST v1 (`server/INTERNAL_API.md`); changing it means changing the caller and its contract test.

## Scheduling Hotspots
- Planner (pure): `server/src/scheduling/planner.ts`, DST rules in `localTime.ts`.
- Runner and ledger: `server/src/scheduling/runner.ts`, `db/repositories/jobRuns.ts`; what each event does: `scheduling/actions.ts`.
- Saving settings or schedules calls `scheduler.markEdited()` so past events never back-fire.
- Old behavior kept on purpose and documented in `docs/rebuild/P0-findings.md` (P4 section).

## Hardware Hotspots
- Interface and input checks: `server/src/driver/podDriver.ts`; protocol: `driver/franken/protocol.ts`; socket: `driver/franken/connection.ts`.
- Away-mode rule: `server/src/device/deviceService.ts`. Gestures: `device/gestures.ts`. Monitor: `driver/monitor.ts`.
- Pod 3 and Pod 5 rules (`driver/adapters/podModel.ts`) are unverified on hardware.

## Review Cautions
- Temperatures are integer °F in the API and hardware levels in the driver; the driver rejects anything outside 55-110 °F rather than clamping.
- Autopilot changes temperature while someone sleeps: keep every guard in `docs/rebuild/autopilot-safety.md` tested, and break a guard once to prove its test when you touch it.
- Firewall scripts must keep their revert path (`block_internet_access.sh --test N`).
- Install/update scripts run as root on a device that is hard to reach; keep sudoers lines byte-identical.

# Code smells
- Any complicated functions should have concise, short comments explaining what the function does
- Do not write obscure code with abbreviated variable names <= 2 characters
- Scalability is important, don't write one off hacks. Ensure new files and code are placed in appropriate locations.
