# Contributing

eightless runs on hardware people sleep on, inside homes where a broken update is hard to fix. It is
maintainer-led: contributions are welcome, and the maintainer decides scope and what is merged.
Stability on real Pods comes before new features.

## Before you start

- **Small fixes** (roughly under 100 lines): open a pull request.
- **Anything larger**, a new feature, or a change to the install and update scripts: open an issue
  first and wait for a go-ahead. Work started without one may be declined.
- **UI redesigns:** suggestions and mockups are welcome in an issue; a different direction belongs
  in a fork.

## Reporting a problem

Open an issue with your Pod model, the eightless version (Settings, Device), what you expected and
what happened. If it is about the Pod itself, attach the output of `fs-debug` (run it on the Pod over
SSH) after reading it for anything you would rather not post.

## Development

Node 24 (Volta pins 24.11.0), npm workspaces: `shared/`, `server/`, `app/`. Python 3.9+ for
`biometrics/`. See `AGENTS.md` for the layout and `server/README_SERVER.md` for the server.

```sh
npm ci
npm run dev        # server with a fake Pod (no hardware) plus the app
```

Before a pull request, run what CI runs:

```sh
npm run lint && npm run format:check && npm run typecheck && npm test
npm run e2e                                         # Playwright
python -m unittest discover -s biometrics/tests     # needs biometrics/requirements.txt
python -m unittest discover -s scripts/tests
shellcheck -x scripts/*.sh scripts/firewall/*.sh scripts/dev/*.sh
npm run build                                       # then commit server/dist and server/public
```

The built server (`server/dist/`) and app (`server/public/`) are committed, because the Pod installs
without building. CI fails if they do not match the sources.

## Rules that protect existing Pods

These are not style preferences: breaking one can break a Pod in someone's home.

1. **Database changes are additive.** Do not alter `sleep_records`, `vitals` or `movement` (the
   Python biometrics write them) or drop anything an older release reads: an update that fails
   rolls back to the previous release, which must still open the database. Schema changes go
   through Drizzle migrations; read the generated SQL (see `server/README_SERVER.md`).
2. **Paths, service names and sudoers lines stay.** `/home/dac/free-sleep`,
   `/persistent/free-sleep-data`, the `free-sleep` and `free-sleep-stream` units, their working
   directories, the script paths in sudoers and the `fs-*` shortcuts keep their names. Existing Pods
   update through the `update.sh` they already have.
3. **Old settings files are read, never moved or changed.** The LowDB JSON files under
   `lowdb/` stay as they are so a rollback still finds them.
4. **Install, update and firewall scripts run as root on a device that is hard to reach.** Keep
   their revert paths (`update.sh` restores the previous release; `block_internet_access.sh --test N`
   removes its rules by itself), add a test under `scripts/tests/`, and run shellcheck. To try an
   update on a Pod, use `scripts/dev/rehearse_update.sh`: it snapshots the database first and can
   roll back.
5. **Autopilot's limits are tested.** Its guards are listed in `docs/autopilot-safety.md`. When you
   change one, break it once and watch its test fail.
6. **Temperatures are whole °F at the API and hardware levels in the driver.** The driver rejects
   anything outside 55-110 °F rather than clamping it.

## Pull requests

- One purpose per pull request, small enough to review. Large mixed changes will wait or be declined.
- TypeScript for the server, app and shared code; Python only in `biometrics/`; shell only in
  `scripts/`.
- Keep the tooling: Volta, npm, TypeScript, ESLint and Prettier. Discuss a change of runtime,
  package manager or build tool in an issue first; the Pod's environment is unusual.
- Rebase on `main` so the pull request merges cleanly.
- Say how you tested: the fake Pod (`npm run dev`), the test suites, or a real Pod (which model).

Contributions are under the repository's license (`LICENSE.md`).
