# Parity checklist: Control and Schedule pages (P7-2)

Every control and notification in the old pages (`app/legacy/src/pages/ControlTempPage/*`,
`app/legacy/src/pages/SchedulePage/*`, `app/legacy/src/components/SideControl.tsx`) and where it
lives now. Paths are under `app/src/`. Tick each row when reviewed.

**Signed off by the owner on 2026-11-05.** Every deliberate change below was reviewed one by one and kept, except the Control page's −/+ buttons, which went back to the old 2 s batching. The old code was then deleted: the `app/legacy/src/` paths above are `app/src/` in upstream commit `e517213`.

## Control (`pages/Control/`)

| | Old control or notice | Now | Notes |
|---|---|---|---|
| [x] | Side switch with side names and the other side's target or "Off" (`SideControl showTemp`) | `Control/SideTabs.tsx` | Redesign: both side names in the header with a state line ("66° cooling", "Off", "Away") and a mark on the Pod's "my side"; tapping one selects it (`useSelectedSide`). Wide screens also list both sides in `SidesCard.tsx`. |
| [x] | Status chip: Connecting / Active / Standby | `SideTabs.tsx` state line, `TemperatureControl.tsx` read-out | Redesign: no chip. The header says each side's state, the read-out says "Standby" when off; loading shows the skeleton and a failed status query the Reconnect notice. |
| [x] | Loading skeleton | `ControlPage.tsx` | |
| [x] | "Unable to reach your Pod" + Reconnect | `ControlPage.tsx` | Reconnect refetches `device.status`. |
| [x] | Circular slider (`react-circular-slider-svg`) | `TemperatureRuler.tsx`, `ruler.ts` | Redesign: a horizontal ruler (ticks every °F, labels every 5) centred on the target, scrubbed sideways. `role="slider"`, `aria-valuemin/max/now/valuetext`, arrows ±1 °F, PageUp/Down ±5, Home/End, pointer capture. One mutation on release. |
| [x] | Slider disabled when off, in away mode, or updating | `TemperatureRuler.tsx` `disabled` | Disabled when off; in away mode the away card replaces the controls. Not disabled while a change is in flight; changes are optimistic. |
| [x] | Arc colour by target (`getTemperatureColor`) | `Control/Backdrop.tsx` | Redesign: the whole page takes the target's colour (`temperatureColor`) while the side is on. |
| [x] | Heating/cooling handle styling (`Slider.module.scss`) | Dropped | The read-out's "Warming to"/"Cooling to" says the same. |
| [x] | Read-out: "Cooling to"/"Warming to" ("Cool to"/"Warm to" while adjusting), target, "Off", "Currently at" | `TemperatureControl.tsx` | Same verbs, plus "Holding at" when target and bed match and "Standby" when off. "Currently 72°F" is now "Bed is 72°". |
| [x] | "Turns off at" / "Turns on at" | `Tonight.tsx`, `tonightPlan.ts` | Redesign: a strip ("Off at 7:00 AM · 62° at 2:00 AM") that opens the Schedule page; wide screens show tonight as temperature segments. From the planner (`schedules.preview`) instead of today's weekday schedule, so overnight schedules and away mode are right. Shows the date when more than a day away. |
| [x] | − / + buttons (hidden when off or away, disabled at 55/110 °F) | `TemperatureControl.tsx` | Same 2 s batching (owner's decision): each tap shows at once, one change is sent 2 s after the last tap. Taps still waiting are sent when the side changes or the page closes; moving the ruler replaces them. Redesign: disabled (not hidden) when off, with Cool 62°, Neutral 80° and Warm 95° presets between them (a preset also turns the side on). |
| [x] | Power button Turn on / Turn off (hidden in away mode) | `PowerButton.tsx` | Round button in the header, named "Turn on"/"Turn off". Optimistic; disabled while its own change is pending. |
| [x] | "Analyze sleep" for 20 s after turning off (biometrics enabled) | `PowerButton.tsx` | `jobs.run { job: 'analyzeSleep', side }`. |
| [x] | "Analyzing sleep, results will appear in the data tab" for 2 min | `PowerButton.tsx` | Now says "Sleep tab", the tab's new name. |
| [x] | Priming notice | `Notices.tsx` `PrimingNotice` | From `device.status.isPriming`. |
| [x] | Alarm notice "Alarm at [time]" + Disable | `AlarmNotice.tsx` | Next alarm for the side within a day, from the planner. "Disable" is now "Skip tonight". |
| [x] | Alarm notice "Alarm is disabled" + Enable | `AlarmNotice.tsx` | "Tonight's alarm is off" + "Turn back on" (`alarm.clearOverride`). |
| [x] | Override dialog (time, Save disabled when unchanged) | `AlarmNotice.tsx` move dialog | `alarm.setOverride { mode: 'move' }`; the server computes the expiry. |
| [x] | Enable/disable confirmation dialog | `AlarmNotice.tsx` alert dialog | Skip sends `alarm.setOverride { mode: 'skip', time }` with the last alarm time within the day, so a moved-earlier alarm and the scheduled one are both covered. The old dialog sent a 12-hour `hh:mm` time (bug). |
| [x] | Away notices (both / other / this side) | `Notices.tsx` `AwayNotice`, `AwayCard.tsx` | Both / other: same messages. This side: the away card replaces the controls and has "Turn off away mode". |
| [x] | Water low; unhandled water value with "create an issue" link | `Notices.tsx` `WaterNotice` | Link uses `GITHUB_REPO` (`nullfox/eightless`). |
| [x] | Alarm dismissal dialog (pulsing icon, Dismiss Alarm) | `AlarmDismissal.tsx` | `device.clearAlarm`; closes at once (optimistic). Pulse only with `motion-safe`. |
| [x] | Refetch on side change and 1–1.5 s delayed refetch after each change | `useDeviceStatus.ts` | Replaced by `device.onStatus` (polling every 5 s while the stream is not delivering), optimistic cache updates and invalidation. |

## Schedule (`pages/Schedule/`)

| | Old control or notice | Now | Notes |
|---|---|---|---|
| [x] | Page header "Schedules" | `SchedulePage.tsx` h1 "Schedule" | Plus an "Unsaved changes" badge. |
| [x] | Left/Right side buttons (switching reloaded the day and dropped edits) | `components/SideSwitch.tsx` | The draft is the whole document, so edits on both sides are kept until saved or discarded. |
| [x] | Day tabs (3 letters on phones, full names wider) | `SchedulePage.tsx` tabs | Always 3 letters, full name as the accessible name. Opens on tonight's day (before noon: yesterday), now in the Pod's time zone rather than the phone's. |
| [x] | Schedule chart (MUI line, step, area, blue/red split at 82 °F) | `ScheduleChart.tsx` (Recharts) | Step area chart power-on → power-off. Single colour; the blue/red split was dropped. `role="img"` with a text summary. Hidden when the power schedule is off (as before). |
| [x] | Power on time | `PowerSection.tsx` | |
| [x] | Power off time with "Enter valid, different power on and power off times" | `PowerSection.tsx` | Message "Power on and off must be different times."; shared `isPowerScheduleDurationValid`. Checked on every day of both sides because the server rejects the whole document otherwise. |
| [x] | Power on temperature slider with 55/110 marks | `PowerSection.tsx` native range | Value shown in the label; `aria-valuetext`. |
| [x] | Power "Enabled" switch | `PowerSection.tsx` "Power schedule" | Old page disabled the time fields while off; now only the temperature is disabled. |
| [x] | Save button (only when changed; disabled when invalid or saving) | `SchedulePage.tsx` sticky save bar | Adds Discard and a list of problems on other days/sides (tap to jump there). |
| [x] | Temperature adjustments: time, temperature, remove, "Add schedule" (+1 h, 70 °F), night order, "Time must be between" warning | `TemperatureSteps.tsx` ("Temperature changes") | Time edits apply on blur/Enter so the list does not re-sort under the picker. A time that is already used is refused with a toast (the old page silently overwrote that step). Outside-window warning stays non-blocking. Editable even when the power schedule is off, because the planner runs steps regardless (old page disabled the accordion). |
| [x] | Vibration alarm: enabled switch | `AlarmSection.tsx` | Section explains it needs the power schedule (old accordion was disabled). |
| [x] | Alarm time with "Alarm time must be before power off time" | `AlarmSection.tsx` | Overnight-aware (old check compared on one calendar date). Blocks saving only on days that were changed, as the old page only checked on edit. |
| [x] | Alarm duration 10–180 s | `AlarmSection.tsx` native select | |
| [x] | Vibration pattern rise/double | `AlarmSection.tsx` native select | |
| [x] | Vibration intensity 1–100 % | `AlarmSection.tsx` native range | |
| [x] | Test alarm (10 s, `force`) and "Alarm running now..." | `AlarmSection.tsx` | `alarm.trigger`. |
| [x] | Alarm temperature | Not added | `alarmTemperature` was never in the old UI; it is kept as stored. |
| [x] | Apply to other days: Weekdays / Weekends / Everyday buttons, day checkboxes | `ApplyToDays.tsx` ("Copy to other days") | Old "Weekdays" was Sun–Thu and "Weekends" Fri–Sat (nights); labelled that way now. Presets select instead of toggling. An explicit "Copy Monday to N days" copies into the draft at once instead of at save time. |
| [x] | Accordions disabled while the power schedule is off | Only the alarm is gated | See steps and copy rows. |
| [x] | Everything disabled while saving | `SchedulePage.tsx` fieldset | |
| [x] | Unsaved-changes warning (old TODO) | `UnsavedChangesGuard.tsx` | `useBlocker` dialog for in-app navigation, `beforeunload` for closing the tab. Needed the data router change in `main.tsx`. |
| [x] | Save payload: one side, the day plus selected days | `SchedulePage.tsx` | Whole document, parsed with `SchedulesSchema`, sent to `schedules.save`; the response replaces the cached copy. |
