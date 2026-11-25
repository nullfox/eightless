# eightless

> **eightless is no longer actively maintained.** Use [sleepypod](https://github.com/sleepypod/core)
> ([docs](https://sleepypod.github.io/)) instead: it supports Pod 3, 4 and 5, is actively developed, and has a
> larger community. To move a Pod from eightless, run `scripts/migrate_to_sleepypod.sh` on the Pod as root (it
> backs up `/persistent/free-sleep-data` and removes what eightless added). If sleepypod then logs `EPERM` on
> `dac.sock`, run `rm /deviceinfo/dac.sock && systemctl restart sleepypod`.

**Local control for 8 Sleep Pods. No cloud, no subscription, no internet required.**

eightless installs a small server on the Pod's own embedded Linux computer. You get a phone-first web app for
temperature, schedules, alarms and biometrics, and your bed keeps working if your internet goes down.

It is a fork and rebuild of [Free Sleep](https://github.com/throwaway31265/free-sleep), and it keeps the same
install layout on the Pod.

[**Installation guide**](./INSTALLATION.md) · [Why eightless](#why-eightless) · [Features](#features) · [Developing](#developing)

![App](docs/app.gif)

---

## Contents

- [Why eightless](#why-eightless)
- [Compatibility](#compatibility)
- [Features](#features)
- [Autopilot](#autopilot)
- [Biometrics](#biometrics)
- [FAQ](#faq)
- [How it's built](#how-its-built)
- [Developing](#developing)
- [Other projects](#other-projects)
- [License and acknowledgments](#license-and-acknowledgments)
- [Screenshots](#screenshots)

---

## Why eightless

Free Sleep works, and it is what made local control of the Pod possible. But a bed that heats and cools while you
sleep needs software that is easy to reason about, and Free Sleep's structure made that hard to get to:

- Every schema existed twice (`app/` and `server/`), kept in sync by hand.
- Settings and schedules were JSON files. Any write cancelled and recreated every scheduled job.
- Python and the shell scripts depended on file paths and endpoints nobody had written down.
- Its contribution policy rules out architecture and tooling changes, so a rebuild had to be a fork.

eightless keeps the Pod-side layout and replaces the foundations:

| | Free Sleep | eightless |
|---|---|---|
| **API and types** | REST, schemas duplicated in app and server | tRPC with one shared Zod schema package. Python and shell use a small frozen REST API ([INTERNAL_API.md](server/INTERNAL_API.md)). |
| **Storage** | LowDB JSON files plus Prisma SQLite | One SQLite file. Migrations run at server start. |
| **Native code on the Pod** | Prisma engine | None. `node:sqlite` through Drizzle, so the server has no runtime dependencies. |
| **Scheduling** | node-schedule, rebuilt on every settings write | A pure planner plus a durable ledger. Each event fires once, and a restart catches up only what is safe to. |
| **Hardware access** | Direct socket calls | A typed `PodDriver` interface with a fake for development and tests. |
| **Updates** | Fetched from the upstream repo | Fetched from this repo, health-checked, and rolled back automatically on failure. |
| **Autopilot** | None | Optional, bounded and logged (see [Autopilot](#autopilot)). |
| **Front end** | React + MUI | React 19 + Tailwind 4 on Radix primitives, dark-first and built for a phone in a dark bedroom. |
| **Telemetry** | Sentry DSN built in | Opt-in. No DSN means no Sentry. |

**Why the SQLite change matters.** On a real Pod 4, the prebuilt better-sqlite3 binary would not load (it needs a
newer glibc and libstdc++ than the Pod ships), and it had to be patched by hand. Using Node's built-in SQLite removes
that failure mode, and there is nothing native left to rebuild when the Pod updates.

**How changes are checked.** Updates are rehearsed on a real Pod before they reach `main`. Each Autopilot safety rule has
a test, and each guard was broken once on purpose to confirm its test fails ([safety review](docs/autopilot-safety.md)).

**What eightless is not.** It is deliberately small. There is no HomeKit, MQTT or MCP integration and no native app. If
you want those, see [Other projects](#other-projects). Autopilot's numbers are untuned starting points, not validated
sleep science.

---

## Compatibility

| Model | Status |
|---|---|
| Pod 1 | ❌ Not compatible |
| Pod 2 | ❌ Not compatible |
| Pod 3 | Untested in eightless. Upstream Free Sleep supports it, with or without the SD card. |
| Pod 4 | ✅ The only model eightless has been developed and tested against. |
| Pod 5 | Untested in eightless. Upstream Free Sleep supports it. |

---

## Features

**Control**
- Full control with no internet access. If you lose internet, your Pod keeps running. You can block WAN access
  entirely.
- Dynamic temperature control with live updates.
- Works on phone and desktop.

**Schedules**
- Power on and off times, and temperature steps through the night.
- A daily time to prime the Pod.
- Alarms. If you turn the Pod off before the alarm runs, it does not run.

**Settings**
- Time zone, away mode, side names and the Pod's LED brightness.
- Optional API token to protect changes (`fs-token set <token>` over SSH, or in Settings).

**Insight**
- [Autopilot](#autopilot), off by default, with a dry-run mode and a backtest.
- [Biometrics](#biometrics): heart rate, HRV and breathing rate in 5-minute buckets.
- A status page that shows each component's health, when it last produced output, its last 24 hours as a strip, and an incident list. A poller that has stopped without failing shows up as degraded.
- Schedule against sleep: last night and tonight, with when the bed was on, when someone was in it, and a note where the two disagree.

> **Warning:** blocking internet access on the Pod bypasses blocked-device settings on your network. Use it
> responsibly.

---

## Autopilot

Autopilot is optional and **off by default**, per side. It makes small adjustments on top of your own schedule:

- Slightly cooler in the first half of the night, slightly warmer in the second half.
- A little cooler when your heart rate runs above your own usual for that night.
- Gentle warming before an alarm.

It has three modes per side: **Off**, **Dry run** (decides every 5 minutes and logs what it would do, sends nothing to the
Pod) and **Active**. A backtest replays your last five nights with a side's current settings, so you can see what it
would have done before turning it on.

It is bounded and visible:

- It never moves more than the limit you set (at most ±5 °F from your schedule).
- It pauses when you change the temperature yourself, for as long as you choose (15 minutes to the schedule's next change).
- The Control page says who is setting the temperature right now: you, Autopilot or the schedule.
- It never acts when the side is off, you are away, or you are not in bed.
- Every decision is logged with its reason.

It does **not** detect sleep stages, and its default numbers are starting points that have not been tuned on real
data. See [docs/autopilot-safety.md](docs/autopilot-safety.md) for the safety rules and how each was tested.

---

## Biometrics

> **Only heart rate has been validated.** HRV and breathing rate have not, and may be inaccurate.

Heart rate was validated over 33 sleep periods from 3 males and 3 females, mostly against Apple Watches. Accuracy tends
to be slightly lower for females.

| Metric | Average | Min | Max |
|---|---|---|---|
| RMSE | 2.88 | 1.45 | 7.63 |
| MAE | 1.83 | 1.00 | 5.77 |
| Correlation | 80.8% | 27% | 95% |

**Enable or disable**

```sh
sh /home/dac/free-sleep/scripts/enable_biometrics.sh
sh /home/dac/free-sleep/scripts/disable_biometrics.sh
```

**How it works.** All biometric and sleep data goes into SQLite at `/persistent/free-sleep-data/free-sleep.db`.
`biometrics/stream/stream.py` runs 24/7 and calculates vitals when it detects presence. Vitals are stored in 5-minute
buckets, shown on the Data page, and served by the API as `metrics.vitals.list`. More in
[biometrics/BIOMETRICS.md](biometrics/BIOMETRICS.md).

---

## FAQ

**Is it reversible?**
Yes. Firmware-reset the Pod and you are back on the official 8 Sleep app.

**Will I brick my Pod?**
Pod 3 **without** the SD card, Pod 4 and Pod 5 are impossible to brick, as long as you follow the directions.

**Will it void my warranty?**
eightless is not supported by 8 Sleep, so it could affect your warranty. You can fully reset the firmware at any time,
and nothing about the hardware is permanently modified.

---

## How it's built

| Part | What it is |
|---|---|
| **Server** (`server/`) | Node 24, Hono, tRPC, SQLite (Drizzle, `node:sqlite`), a planner and ledger scheduler, and a typed driver for the Pod's `dac.sock`. Bundled to `server/dist/server.mjs`. |
| **App** (`app/`) | React 19, Tailwind 4, our own components on Radix primitives, TanStack Query over tRPC. Built into `server/public/`. |
| **Shared** (`shared/`) | The Zod schemas both sides use. |
| **Biometrics** (`biometrics/`) | Python. Unchanged algorithms. |
| **Scripts** (`scripts/`) | Install, update, reset and service helpers that run on the Pod. |

---

## Developing

No Pod needed.

```sh
npm ci
npm run dev          # server with a fake Pod (FakeDriver) on :3000, app with hot reload on :5173
```

Open http://localhost:5173. The fake Pod keeps state in memory, and the database is
`server/free-sleep-data/free-sleep.db`. To point the app at a real Pod instead:

```sh
VITE_POD_IP=<pod-ip> npm run dev -w @free-sleep/app
```

**Checks** (CI runs the same):

```sh
npm run lint && npm run format:check && npm run typecheck
npm test             # Vitest: shared, server, app
npm run e2e          # Playwright against npm run dev
npm run build        # server bundle + app; commit server/dist and server/public
python -m unittest discover -s biometrics/tests && python -m unittest discover -s scripts/tests
```

More: [server/README_SERVER.md](server/README_SERVER.md), [app/README_APP.md](app/README_APP.md),
[AGENTS.md](AGENTS.md). To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md). This fork does not merge upstream.

---

## Other projects

eightless is one of several ways to run a Pod locally. They make different trade-offs, so pick what fits.

- **[Free Sleep](https://github.com/throwaway31265/free-sleep)**: the project eightless forked from. The original,
  with its own community.
- **[sleepypod](https://github.com/sleepypod/core)**: a broader platform for Pod 3, 4 and 5 with Home Assistant (MQTT),
  Apple Home (HomeKit) and AI-assistant (MCP) integrations, an iOS app and a bedside dial. AGPL-3.0.
  Choose it if you want those integrations.
- **[opensleep](https://github.com/LiamSnow/opensleep)**: open-source Rust firmware that replaces the Pod 3
  software stack entirely.

eightless aims at the opposite end from sleepypod: fewer moving parts on the Pod, strict types end to end, and updates
that fail safe.

---

## License and acknowledgments

MIT. See [LICENSE.md](LICENSE.md). eightless is not affiliated with 8 Sleep.

- Thanks to [@bobobo1618](https://github.com/bobobo1618) and their research on how the device is controlled via `dac.sock`.
- Thanks to the Free Sleep authors, whose hardware reverse-engineering this builds on.

---

## Screenshots

| | | |
|---|---|---|
| ![Device on](docs/on.PNG) | ![Device off](docs/off.PNG) | ![Scheduled temperature adjustments](docs/schedules.PNG) |
| ![Alarms](docs/alarm.PNG) | ![Health status](docs/health_status.PNG) | ![Settings](docs/settings.PNG) |
| ![Sleep data](docs/sleep_data.PNG) | ![Metrics](docs/metrics.PNG) | ![Movement](docs/movement.PNG) |
| ![Side settings](docs/side_settings.PNG) | ![More settings](docs/settings_2.PNG) | ![Support](docs/support.PNG) |
