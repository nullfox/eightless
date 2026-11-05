# eightless — Local Control for 8 Sleep Pods

eightless is a fork and rebuild of [Free Sleep](https://github.com/throwaway31265/free-sleep). It keeps the
same install layout on the Pod and adds a typed API, a SQLite store, a durable scheduler and an optional,
bounded Autopilot. The rebuild plan and its records are in [docs/rebuild/](docs/rebuild/).

---

## 🛠️ [Installation Instructions](./INSTALLATION.md) 🛠

--- 

## Overview
Free Sleep is an open-source project that lets you control your Eight Sleep Pod locally — without relying on the cloud or the official app.
Each Pod actually runs a small Linux computer inside it. Free Sleep installs a lightweight server on that computer, giving you full local control.
- **Server**: Runs directly on the Pod and talks to its hardware using custom APIs.
- **App**: A phone-first web interface for changing temperatures, schedules, alarms, and settings.

## Compatability
- Pod 1 - ❌ **NOT COMPATIBLE**
- Pod 2 - ❌ **NOT COMPATIBLE**
- Pod 3 - untested in eightless (upstream Free Sleep supports it, with or without the SD card)
- Pod 4 ✅ (the only model this fork has been developed against)
- Pod 5 - untested in eightless (upstream Free Sleep supports it)

---  
![App](docs/app.gif)

---
## FAQ
### Is it reversible?
Yes, you can easily firmware reset the pod and go back to the official 8 Sleep App

### Will I brick my pod?
Pod 3 **without** the SD card, Pod 4, and Pod 5 are impossible to brick - _as long as you follow the directions_ 

### Will it void my warranty?
Free Sleep is not officially supported by 8 Sleep, so there’s always a chance it could affect your warranty.
That said, you can fully reset the firmware and return the Pod to its original state at any time, and there’s no permanent modification made to the hardware.


## Features
- Allows complete control of device WITHOUT requiring internet access. If you lose internet, your pod WILL NOT turn off, it will continue working! You can completely block WAN internet access if you'd like too. (I blocked all internet access from my pod on my router...)
- WARNING: This will bypass blocked devices, please use responsibly
- Dynamic temperature control with real-time updates
- Schedule management: 
  - Set power on/off times 
  - Schedule temperature adjustments
  - Schedule daily time to prime the pod
  - Alarms - If you turn off the Pod prior to the alarm running, then the alarm will not run
- Settings customization: Configure timezones, away mode, brightness of LED on pod
- Website works on desktop and mobile
- **Autopilot (optional, off by default):** small, bounded adjustments on top of your schedule (cooler early in the night, warmer late, a little cooler when your heart rate runs above your own usual for the night, gentle warming before an alarm). Never more than the limit you set (at most ±5°F), paused while you change the temperature yourself, and every decision is logged. It does not detect sleep stages.
- **Optional API token:** protect changes with a token (`fs-token set <token>` over SSH, or in Settings).


### Biometrics 📈
- **The only biometrics data that has been validated is heart rate**, HRV & breathing rates have not been validated & may be inaccurate.
Heart rates were validated over 33 sleep periods from 3 males & 3 females against mostly Apple Watches. 
**Heart rate calculations tend to be slightly less accurate for females**
- Summary statistics for all 33 periods:
  - RMSE - 2.88 average, 1.45 min, 7.63 max 
  - Correlation - 80.8% average, 27% min, 95% max
  - MAE - 1.83 average, 1 min, 5.77 max
- How to enable:
  - `sh /home/dac/free-sleep/scripts/enable_biometrics.sh`
- How to disable:
  - `sh /home/dac/free-sleep/scripts/disable_biometrics.sh`

#### Biometrics Overview

All biometric and sleep data is inserted into SQLite @ `/persistent/free-sleep-data/free-sleep.db`.

1. Vitals (Heart rate, breath rate, HRV) `biometrics/stream/stream.py` - This runs 24/7 and calculates vitals when it detects presence.
Vitals are stored in 5-minute buckets; the Data page shows them, and the API serves them as `metrics.vitals.list`.


---
## Technical details

- **Server** (`server/`): Node 24, Hono, tRPC, SQLite (Drizzle, better-sqlite3), a planner + ledger scheduler, and a
  typed driver for the Pod's `dac.sock`. Bundled to `server/dist/server.mjs`. Python and the shell scripts use a
  small frozen REST surface documented in [server/INTERNAL_API.md](server/INTERNAL_API.md).
- **App** (`app/`): React 19, Tailwind 4, our own components on Radix primitives, TanStack Query over tRPC. Built into `server/public/`.
- **Shared** (`shared/`): the Zod schemas both sides use.
- **Biometrics** (`biometrics/`): Python; unchanged algorithms. See [biometrics/BIOMETRICS.md](biometrics/BIOMETRICS.md).

## Developing (no Pod needed)

```sh
npm ci
npm run dev          # server with a fake Pod (FakeDriver) on :3000, app with hot reload on :5173
```

Open http://localhost:5173. The fake Pod keeps state in memory; the database is `server/free-sleep-data/free-sleep.db`.
To point the app at a real Pod instead: `VITE_POD_IP=<pod-ip> npm run dev -w @free-sleep/app`.

Checks (CI runs the same):

```sh
npm run lint && npm run format:check && npm run typecheck
npm test             # Vitest: shared, server, app
npm run e2e          # Playwright against npm run dev
npm run build        # server bundle + app; commit server/dist and server/public
python -m unittest discover -s biometrics/tests && python -m unittest discover -s scripts/tests
```

More: [server/README_SERVER.md](server/README_SERVER.md), [app/README_APP.md](app/README_APP.md), [AGENTS.md](AGENTS.md).

## Contributing
- This fork does not merge upstream; upstream's process is in [CONTRIBUTING.md](CONTRIBUTING.md).

---

## License
This project is licensed under the MIT License. See the `LICENSE.md` file for details.

---

## Acknowledgments
- Huge thanks to [@bobobo1618](https://github.com/bobobo1618) & their research on how the device is controlled via dac.sock


---

## App screenshots
![Device on](docs/on.PNG)
![Device off](docs/off.PNG)
![Scheduled temperature adjustments](docs/schedules.PNG)
![Alarms](docs/alarm.PNG)
![Health status](docs/health_status.PNG)
![Settings](docs/settings.PNG)
![Biometrics - 1](docs/sleep_data.PNG)
![Biometrics - 2](docs/metrics.PNG)
![Biometrics - 3](docs/movement.PNG)
![Settings](docs/settings.PNG)
![Settings](docs/settings_2.PNG)
![Support](docs/support.PNG)


