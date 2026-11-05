# Parity checklist: Control and Schedule pages (P7-2)

Every control and notification in the old pages (`app/legacy/src/pages/ControlTempPage/*`,
`app/legacy/src/pages/SchedulePage/*`, `app/legacy/src/components/SideControl.tsx`) and where it
lives now. Paths are under `app/src/`. Tick each row when reviewed.

## Control (`pages/Control/`)

| | Old control or notice | Now | Notes |
|---|---|---|---|
| [ ] | Side switch with side names and the other side's target or "Off" (`SideControl showTemp`) | `components/SideSwitch.tsx` (`showTemperature`) | Toggle group bound to `uiStore.side`, remembered in the browser under the old `side` key. |
| [ ] | Status chip: Connecting / Active / Standby | `ControlPage.tsx` badge | Adds "Offline" when the status query fails. |
| [ ] | Loading skeleton | `ControlPage.tsx` | |
| [ ] | "Unable to reach your Pod" + Reconnect | `ControlPage.tsx` | Reconnect refetches `device.status`. |
| [ ] | Circular slider (`react-circular-slider-svg`) | `TemperatureDial.tsx`, `dialGeometry.ts` | Rebuilt: SVG `role="slider"`, `aria-valuemin/max/now/valuetext`, arrows ±1 °F, PageUp/Down ±5, Home/End, pointer capture, whole ring is the hit area. One mutation on release. The old slider had two handles (current and target, either drag set the target); now one target handle plus a dot for the current temperature. |
| [ ] | Slider disabled when off, in away mode, or updating | `TemperatureDial.tsx` `disabled` | Not disabled while a change is in flight; changes are optimistic. |
| [ ] | Arc colour by target (`getTemperatureColor`) | `lib/temperature.ts` `temperatureColor` | Same thresholds and colours. |
| [ ] | Heating/cooling handle styling (`Slider.module.scss`) | Dropped | The read-out's "Warming to"/"Cooling to" says the same. |
| [ ] | Read-out: "Cooling to"/"Warming to" ("Cool to"/"Warm to" while adjusting), target, "Off", "Currently at" | `TemperatureControl.tsx` `Readout` | Same wording ("Currently 72°F"). |
| [ ] | "Turns off at" / "Turns on at" | `TemperatureControl.tsx` `Readout` | From the planner (`schedules.preview`) instead of today's weekday schedule, so overnight schedules and away mode are right. Shows the date when more than a day away. |
| [ ] | − / + buttons (hidden when off or away, disabled at 55/110 °F) | `TemperatureControl.tsx` | Same 2 s batching (owner's decision): each tap shows at once, one change is sent 2 s after the last tap. Taps still waiting are sent when the side changes or the page closes. |
| [ ] | Power button Turn on / Turn off (hidden in away mode) | `PowerButton.tsx` | Optimistic; disabled while its own change is pending. |
| [ ] | "Analyze sleep" for 20 s after turning off (biometrics enabled) | `PowerButton.tsx` | `jobs.run { job: 'analyzeSleep', side }`. |
| [ ] | "Analyzing sleep, results will appear in the data tab" for 2 min | `PowerButton.tsx` | |
| [ ] | Priming notice | `Notices.tsx` `PrimingNotice` | From `device.status.isPriming`. |
| [ ] | Alarm notice "Alarm at [time]" + Disable | `AlarmNotice.tsx` | Next alarm for the side within a day, from the planner. "Disable" is now "Skip tonight". |
| [ ] | Alarm notice "Alarm is disabled" + Enable | `AlarmNotice.tsx` | "Tonight's alarm is off" + "Turn back on" (`alarm.clearOverride`). |
| [ ] | Override dialog (time, Save disabled when unchanged) | `AlarmNotice.tsx` move dialog | `alarm.setOverride { mode: 'move' }`; the server computes the expiry. |
| [ ] | Enable/disable confirmation dialog | `AlarmNotice.tsx` alert dialog | Skip sends `alarm.setOverride { mode: 'skip', time }` with the last alarm time within the day, so a moved-earlier alarm and the scheduled one are both covered. The old dialog sent a 12-hour `hh:mm` time (bug). |
| [ ] | Away notices (both / other / this side) | `Notices.tsx` `AwayNotice` | Same three messages. |
| [ ] | Water low; unhandled water value with "create an issue" link | `Notices.tsx` `WaterNotice` | Link uses `GITHUB_REPO` (still the `OWNER/eightless` placeholder). |
| [ ] | Alarm dismissal dialog (pulsing icon, Dismiss Alarm) | `AlarmDismissal.tsx` | `device.clearAlarm`; closes at once (optimistic). Pulse only with `motion-safe`. |
| [ ] | Refetch on side change and 1–1.5 s delayed refetch after each change | `useDeviceStatus.ts` | Replaced by `device.onStatus` (polling every 5 s while the stream is not delivering), optimistic cache updates and invalidation. |

## Schedule (`pages/Schedule/`)

| | Old control or notice | Now | Notes |
|---|---|---|---|
| [ ] | Page header "Schedules" | `SchedulePage.tsx` h1 "Schedule" | Plus an "Unsaved changes" badge. |
| [ ] | Left/Right side buttons (switching reloaded the day and dropped edits) | `components/SideSwitch.tsx` | The draft is the whole document, so edits on both sides are kept until saved or discarded. |
| [ ] | Day tabs (3 letters on phones, full names wider) | `SchedulePage.tsx` tabs | Always 3 letters, full name as the accessible name. Opens on tonight's day (before noon: yesterday), now in the Pod's time zone rather than the phone's. |
| [ ] | Schedule chart (MUI line, step, area, blue/red split at 82 °F) | `ScheduleChart.tsx` (Recharts) | Step area chart power-on → power-off. Single colour; the blue/red split was dropped. `role="img"` with a text summary. Hidden when the power schedule is off (as before). |
| [ ] | Power on time | `PowerSection.tsx` | |
| [ ] | Power off time with "Enter valid, different power on and power off times" | `PowerSection.tsx` | Message "Power on and off must be different times."; shared `isPowerScheduleDurationValid`. Checked on every day of both sides because the server rejects the whole document otherwise. |
| [ ] | Power on temperature slider with 55/110 marks | `PowerSection.tsx` native range | Value shown in the label; `aria-valuetext`. |
| [ ] | Power "Enabled" switch | `PowerSection.tsx` "Power schedule" | Old page disabled the time fields while off; now only the temperature is disabled. |
| [ ] | Save button (only when changed; disabled when invalid or saving) | `SchedulePage.tsx` sticky save bar | Adds Discard and a list of problems on other days/sides (tap to jump there). |
| [ ] | Temperature adjustments: time, temperature, remove, "Add schedule" (+1 h, 70 °F), night order, "Time must be between" warning | `TemperatureSteps.tsx` ("Temperature changes") | Time edits apply on blur/Enter so the list does not re-sort under the picker. A time that is already used is refused with a toast (the old page silently overwrote that step). Outside-window warning stays non-blocking. Editable even when the power schedule is off, because the planner runs steps regardless (old page disabled the accordion). |
| [ ] | Vibration alarm: enabled switch | `AlarmSection.tsx` | Section explains it needs the power schedule (old accordion was disabled). |
| [ ] | Alarm time with "Alarm time must be before power off time" | `AlarmSection.tsx` | Overnight-aware (old check compared on one calendar date). Blocks saving only on days that were changed, as the old page only checked on edit. |
| [ ] | Alarm duration 10–180 s | `AlarmSection.tsx` native select | |
| [ ] | Vibration pattern rise/double | `AlarmSection.tsx` native select | |
| [ ] | Vibration intensity 1–100 % | `AlarmSection.tsx` native range | |
| [ ] | Test alarm (10 s, `force`) and "Alarm running now..." | `AlarmSection.tsx` | `alarm.trigger`. |
| [ ] | Alarm temperature | Not added | `alarmTemperature` was never in the old UI; it is kept as stored. |
| [ ] | Apply to other days: Weekdays / Weekends / Everyday buttons, day checkboxes | `ApplyToDays.tsx` ("Copy to other days") | Old "Weekdays" was Sun–Thu and "Weekends" Fri–Sat (nights); labelled that way now. Presets select instead of toggling. An explicit "Copy Monday to N days" copies into the draft at once instead of at save time. |
| [ ] | Accordions disabled while the power schedule is off | Only the alarm is gated | See steps and copy rows. |
| [ ] | Everything disabled while saving | `SchedulePage.tsx` fieldset | |
| [ ] | Unsaved-changes warning (old TODO) | `UnsavedChangesGuard.tsx` | `useBlocker` dialog for in-app navigation, `beforeunload` for closing the tab. Needed the data router change in `main.tsx`. |
| [ ] | Save payload: one side, the day plus selected days | `SchedulePage.tsx` | Whole document, parsed with `SchedulesSchema`, sent to `schedules.save`; the response replaces the cached copy. |
