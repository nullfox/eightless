# Autopilot safety guards

Autopilot changes a side's temperature while someone sleeps, so each of its limits has a guard in
the code and a test in `server/test/autopilot/`. Every guard below was broken once on purpose and
its test failed before the code was restored. When you change a guard, do the same: break it, watch
its test fail, then restore it.

## Rules

The target is the schedule's baseline plus three offsets, computed separately, then summed and
clamped: the phase offset, the reactive (heart-rate) offset and the pre-wake offset.
`decide.ts` evaluates, in order:

- **Suspend** when the side is away or off, the schedule is paused, a manual change is holding
  Autopilot off, the alarm is vibrating, or the Pod is priming. Offsets are frozen; nothing is
  applied.
- **R1 Not in bed:** offsets decay toward zero (R4) and nothing else runs; a long absence also
  ends the reactive offset's hold.
- **R2 Night phase:** cooler (`phaseCoolF`) in the first half of the night between sleep onset and
  planned wake, warmer (`phaseWarmF`) in the second, with a linear ramp around the midpoint. No
  phase offset for nights under 3 hours.
- **R3 Elevated heart rate:** with at least 6 heart-rate buckets tonight, two consecutive buckets
  at or above `hrElevatedZ` (a robust z-score against tonight's median) add one cooling step,
  held for `coolHoldMin`. The newer bucket must be at most 10 minutes old and at most 10 minutes
  after the one before it.
- **R4 Decay:** after the hold, the reactive offset moves one step toward zero every
  `decayStepMin`.
- **R5 Pre-wake:** in the last `preWakeLeadMin` before an alarm, warm one step every 15 minutes up
  to `preWakeMaxF`, never above the alarm temperature, stopping 5 minutes before the alarm. It
  clears reactive cooling.

## Guards

| # | Requirement | Guard (where) | Test |
|---|---|---|---|
| 1 | Never beyond the schedule's baseline ± `maxDeltaF`, or outside 55-110 °F | band clamp in `decide.ts` | decide: "1. the target never leaves..." (every baseline 55-110 × device targets × offsets) |
| 2 | At most one change per `minChangeIntervalMin` | rate limit in `decide.ts` | decide: "rate limit" and "2. at most one change..." |
| 3 | Never acts when the side is off, away, nobody is in bed with no offset to undo, during a schedule override, or while the Pod primes | suspension checks in `runner.ts`; absent rule in `decide.ts` | runner: "safety 3: ... suspends Autopilot"; decide: "3. absent with no offset" |
| 4 | A manual change suspends Autopilot | manual-override detection in `runner.ts` | runner: "safety 4: a +2 °F manual change at 02:00 holds Autopilot off until 03:00" |
| 5 | Turned off, or with no memory of an offset, it restores only what it set itself | `restoreAfterDisable` in `runner.ts` | runner: both "safety 5" tests |
| 6 | A driver failure never leaves an unrecorded change | failure branch in `runner.ts` | runner: "safety 6: a driver failure is recorded..." |
| 7 | The alarm wins at alarm time | pre-wake ends at the alarm (`decide.ts`); `alarm-active` suspension (`runner.ts`) | decide: "7. at and after the alarm time..."; runner: "alarm-active" |
| 8 | Nothing runs before the clock is set | `clock-not-set` suspension in `runner.ts` | runner: "safety 8: nothing runs before the clock is set" (someone is in bed, so the test would fail if it ran) |
| 9 | The phase offset never jumps | ramp in `phaseOffsetF`; every change is at most `stepF` from the device's target | decide: "9. the phase offset moves at most one step..." (minute sweep over the night) |
| 10 | `preWakeMaxF` above `maxDeltaF`, or `maxDeltaF` above 5, is rejected | `SideAutopilotConfigSchema` (`shared/`) | decide: "10. maxDeltaF above 5..." |

Two rule guards beyond these, also broken once to prove their tests:

| Rule | Guard | Test |
|---|---|---|
| The heart-rate rule cools once per new pair of elevated 5-minute buckets (a tick would otherwise re-trigger on the same two) | `lastTriggerBucketAt` | "R3 ... once per new trigger" |
| Pre-wake never warms above the alarm temperature | `byAlarmTemperature` cap | "R5 never warms above the alarm temperature" |
| The heart-rate rule reads only a recent pair of readings, not two with a gap between them | `HEART_RATE_MAX_AGE` and `HEART_RATE_MAX_GAP` in `elevatedHeartRateAt` (each removed once) | "R3 reads only a recent pair of readings at most 10 minutes apart" |

Dry run and the manual hold, also broken once each:

| Guard | Test | Broken how | Result |
|---|---|---|---|
| A dry run sends nothing to the Pod | runner: "decides and records, but sends nothing to the Pod" | the dry-run branch removed | failed |
| Moving a live side to dry run puts the schedule back first | runner: "moving a live side to dry run puts the schedule back first" | the restore call skipped in dry run | failed |
| The pretended target is not mistaken for a manual change, and a real manual change still holds a dry run off | runner: "a change by hand still holds it off", "a value set by hand is not mistaken ... once the hold has passed" | the real target compared with the schedule only | failed |
| Going live after a dry run starts from the Pod's real target | runner: "a hand-set value that happens to equal the pretended target is still a hand-set value" | the reset of the remembered target removed | **first passed** (no test covered it); the test was added, then failed |
| The hold after a manual change is the one the side chose | runner: "the hold after a manual change is the one the side chose" | the choice replaced by the old rule | failed |
| Backtest uses the side's own limits | api: "backtest replays the last nights with this side's own limits" | the `maxDeltaF` argument removed | failed |

A dry run is stored as "not enabled" in the old `enabled` column, so code from before dry run
never acts on one (config test: "a dry run is stored as not enabled"). That one is asserted on the
stored column, not by breaking a guard.

Design choices behind these:
- Every change moves the target at most `stepF` from the device's current target, so no rule
  (phase, heart rate, pre-wake, getting out of bed) can make a jump.
- Controller state is stored with every decision row, so a restart neither forgets an offset nor
  applies one twice; guard 5 reads the last row to tell whether Autopilot set the current target.
- Autopilot is off by default for each side, and it does not run at all after a failed import of
  old settings.

Not yet evidence: every number in `PROFILE_PARAMETERS` is an untuned starting value (on the first
real night the curve ran too cold). Tune them from real nights with the replay tool:
`node server/src/autopilot/replay.ts <copy of free-sleep.db> <from> <to>`.
