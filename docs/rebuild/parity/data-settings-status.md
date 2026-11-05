# Parity checklist: Data, Settings, Status (P7-2)

Every control and notification in the old pages (`app/legacy/src/pages/{DataPage,SettingsPage,StatusPage}` and the components they use), and where it lives now. Paths are under `app/src/pages/`. Tick each row when reviewed. After the redesign (2026-11-05), `Data/` is `Sleep/` (`DataPage` is `SleepTab`, `SleepPage` is `SleepWeek`), Logs is `Settings/LogsPage.tsx` and Status is `Settings/status/`.

**Signed off by the owner on 2026-11-05.** Every deliberate change below was reviewed one by one and kept, except the Control page's −/+ buttons, which went back to the old 2 s batching. The old code was then deleted: the `app/legacy/src/` paths above are `app/src/` in upstream commit `e517213`.

## Data

| ☑ | Old | Now | Notes |
|---|---|---|---|
| ☑ | Data landing page: link cards to Sleep and Logs | `Data/DataPage.tsx`: Sleep / Logs tab links (nested routes `data/sleep`, `data/logs`; `/data` redirects to Sleep) | Tabs replace the landing page and the back-arrow header. |
| ☑ | Vitals sub-page (`VitalsPage.tsx`) | Dropped | It was an empty page with only a header. Vitals are on the Sleep page, as before. |
| ☑ | Side used for data (from the app store) | `DataPage.tsx` side picker (writes `uiStore.side`, labelled with the side names) | The old page had no picker on it; it used the side last chosen on Control. |
| ☑ | Week navigation: previous / next, range label, next hidden in the current week | `Data/SleepPage.tsx` | Same range (past 7 days plus 2 ahead, a week per step). Next is disabled rather than hidden, so the layout does not shift. 44 px buttons instead of bare icons. |
| ☑ | "No data available for the selected time range" | `SleepPage.tsx` | Same text. |
| ☑ | Sleep bar chart (D3): in-bed intervals per night on a 6 PM-shifted hour scale, tap a bar to select, selected night highlighted with ▲ | `Data/SleepWeekChart.tsx` | Same scale rules (hours before 6 PM shift to the next morning, one hour of headroom, 6 PM–6 PM fallback, intervals clipped to the record). Each night is a real button with an accessible name; selection is `aria-pressed` plus brighter bar and label instead of the ▲. |
| ☑ | Default selection: the latest record | `SleepPage.tsx` | Derived during render instead of set in an effect. |
| ☑ | (none) | Unreadable sleep records list with id and reason | New: the API reports invalid rows instead of dropping them. |
| ☑ | Sleep summary card: period, bedtime, wake time, duration, times exited bed | `Data/SleepRecordCard.tsx` | Times are shown in the Pod's time zone (the old card used the phone's). |
| ☑ | Edit record: dialog with two date-time pickers, Cancel / Save | `SleepRecordCard.tsx` | Native `datetime-local` inputs in the Pod's time zone; Save is disabled with a message when a time is missing, skipped by DST, or the end is not after the start. Calls `metrics.sleep.updateWindow`. |
| ☑ | Delete record: `window.confirm`, then delete; `alert` on failure | `SleepRecordCard.tsx` | Alert dialog to confirm; failures are a toast. Calls `metrics.sleep.delete`. |
| ☑ | Health metrics card: heart rate, min HR, max HR, HRV, breath rate; spinner while loading; `--` when empty | `Data/VitalsSummaryCard.tsx` | Null shows "—" (a real 0 is no longer hidden as `--`). Skeleton instead of spinner. |
| ☑ | Heart rate chart + info banner (validated with six participants, link to documentation) | `Data/VitalsChart.tsx` | Same text; links to `GITHUB_REPO` from `@free-sleep/shared`. |
| ☑ | Breathing rate chart + "Breath rate accuracy has not been verified." | `VitalsChart.tsx` | Same text. A 0 from Python (could not compute) is a gap, not a point. |
| ☑ | HRV chart + "HRV accuracy has not been verified." | `VitalsChart.tsx` | As above. |
| ☑ | Vitals downsampling to the chart width | Dropped | A night is about 100 five-minute buckets; Recharts draws that without thinning. |
| ☑ | Movement chart: 1-minute max, thresholds 200 / 900, active blocks widened to 10 minutes, y labels REM / Light / Awake | `Data/MovementChart.tsx`, `Data/movementLevels.ts` | Same bucketing, labelled "Movement level" with Low / Medium / High and the thresholds listed; the caption says it is not a sleep stage (P7-3). |
| ☑ | Error boundaries per chart | `SleepPage.tsx` | Kept, one per chart. |
| ☑ | Logs: file picker (newest first, default newest) | `Data/LogsPage.tsx` | Native select. |
| ☑ | Logs: live stream over SSE, last 1000 lines, auto-scroll only when at the bottom | `LogsPage.tsx` | The server now returns a bounded tail (`system.logs`); it is polled every 3 s while the page is open. Auto-scroll rule kept. A note shows when the tail is truncated. |

## Settings

| ☑ | Old | Now | Notes |
|---|---|---|---|
| ☑ | Connection badge in the page header (mobile) | Dropped here | Connection and health are the shell's `HealthBanner` and the Status page. |
| ☑ | Time zone select (error state when unset) | `Settings/DeviceSettingsSection.tsx` | Native select over `TIME_ZONES`. The time zone can no longer be unset (new installs default to UTC), so `SettingsPage.tsx` shows a notice while it is still UTC. |
| ☑ | Temperature format toggle | `DeviceSettingsSection.tsx` | Celsius / Fahrenheit toggle group. |
| ☑ | LED brightness slider (Off … 100 %, saves on release) | `DeviceSettingsSection.tsx` | `device.setHubSettings({ ledBrightness })` on release; current value from `device.status`. |
| ☑ | Side name per side (max 20, saves on blur) | `Settings/SideSettingsSection.tsx` | Also saves on Enter. |
| ☑ | Away mode per side + hint text | `SideSettingsSection.tsx` | Same hint text. |
| ☑ | (none) | Tap gestures per side (double, triple, quadruple) | New (`Settings/TapSettings.tsx`). Temperature taps: direction and amount (°F). Alarm taps are not offered (the server does not act on them, as before); a gesture stored as one, like the default quadruple tap, shows "Does nothing" and can be switched to a temperature tap. |
| ☑ | Prime daily switch, prime time | `Settings/PrimingSection.tsx` | Time saves on blur, not on each keystroke. |
| ☑ | Prime now button / "Device is currently priming" | `PrimingSection.tsx` | `device.prime`. |
| ☑ | Priming hint | `PrimingSection.tsx` | Same text. |
| ☑ | Biometrics switch (only when installed) + "run this command over SSH" | `Settings/FeaturesSection.tsx` | Adds installation status and an Install biometrics button (`services.enableBiometrics`, polled while it runs); the SSH command stays as the fallback. |
| ☑ | Sentry error reporting switch | `FeaturesSection.tsx` | `services.update({ sentryLogging })`. |
| ☑ | (none) | API token: set (min 16), clear | New (`Settings/ApiTokenSection.tsx`): `system.setApiToken`, stored locally with `writeApiToken`. |
| ☑ | Device info: cover / hub version chips (hidden when "Version not found"), Free Sleep version + branch | `Settings/DeviceSection.tsx` | Same. |
| ☑ | Wi-Fi strength chip (hidden at 0; under 40 error, under 70 warning) | `DeviceSection.tsx` | Same thresholds, shown as Weak / Fair / Good plus the percentage. |
| ☑ | "Up to date" chip / "Free-sleep update available" with latest and current version | `DeviceSection.tsx` | Adds "Could not check for updates: reason" when the check fails (it used to show nothing). |
| ☑ | Update dialog: confirm, updating, completed (auto reload) / failed | `Settings/UpdateDialog.tsx` | `system.update`, then polls `device.status` until the new version answers. Reload is a button rather than automatic. |
| ☑ | Reboot Pod now + confirm dialog | `DeviceSection.tsx` | `system.reboot`. |
| ☑ | Reboot once a day + text | `DeviceSection.tsx` | Same text. |
| ☑ | License and disclaimer modal | `Settings/LicenseDialog.tsx`, `Settings/licenseText.ts` | Text unchanged. |
| ☑ | Global "isUpdating" disabling every control | Per-section | Each section disables its own controls while its save is in flight; errors are toasts. |
| ☑ | Donate / Discord | Dropped | Already removed upstream. |

## Status

| ☑ | Old | Now | Notes |
|---|---|---|---|
| ☑ | "Server Status" title and "Updated at" time | `Status/StatusPage.tsx` | Time in the Pod's time zone. |
| ☑ | Polling every 5 s | `StatusPage.tsx` | Every 10 s (P7-2 brief). |
| ☑ | One row per old server-status key (name, chip, description, error message, timestamp) | `StatusPage.tsx` | Rows are now `system.health` components (name, ok / degraded / failed, message, since) with an overall status. The old six-state chip maps to icon + word, never colour alone. |
| ☑ | Biometrics jobs in the list (installation, stream, analyze sleep, calibration) | `Status/JobList.tsx` | From `services.get`, with the same six statuses, description, error and timestamp. |
| ☑ | Run button on analyze sleep and calibration jobs (disabled while started / for 30 s) | `JobList.tsx` | `jobs.run({ job, side })`; disabled while the request is in flight or the job is started. The fixed 30 s lockout is dropped; the job's own status disables it. Reboot and update are not on this page (they are in Settings, as before). |
