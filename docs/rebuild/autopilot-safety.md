# Autopilot Tier 1: safety review (P8-10)

Each requirement in HANDOFF.md 6.7 has a test. Each guard was broken once on purpose; the named
test failed, and the code was restored. Tests live in `server/test/autopilot/`.

| 6.7 | Requirement | Guard (where) | Test | Broken how | Result |
|---|---|---|---|---|---|
| 1 | Never beyond baseline ± maxDeltaF or 55-110 °F | band clamp in `decide.ts` | decide: "1. the target never leaves..." (every baseline 55-110 × device targets × offsets) | band lower bound replaced by 55 °F | failed |
| 2 | At most one change per minChangeIntervalMin | rate limit in `decide.ts` | decide: "rate limit" and "2. at most one change..." | rate limit removed | both failed |
| 3 | Never acts when off, away, absent-with-no-offset, or during a schedule override | suspension checks in `runner.ts`; R1 in `decide.ts` | runner: "6.7.3: powered-off / away / alarm-active / schedule-override suspends"; decide: "3. absent with no offset" | powered-off check removed | failed |
| 4 | A manual change suspends Autopilot | manual-override detection in `runner.ts` | runner: "P8-5 / 6.7.4: a +2 °F manual change at 02:00 holds Autopilot off until 03:00" | detection removed | failed |
| 5 | Off (or no memory): restore only what Autopilot set | `restoreAfterDisable` in `runner.ts` | runner: both "6.7.5" tests | "who set it" check removed | failed |
| 6 | A driver failure never leaves an unrecorded change | failure branch in `runner.ts` | runner: "6.7.6: a driver failure is recorded..." | failure row not written | failed |
| 7 | The alarm wins at alarm time | pre-wake ends at the alarm (`decide.ts`); `alarm-active` suspension (`runner.ts`) | decide: "7. at and after the alarm time..."; runner: "alarm-active" | pre-wake allowed past the alarm | failed |
| 8 | Nothing before the clock gate | `clock-not-set` suspension in `runner.ts` | runner: "6.7.8: nothing runs before the clock is set" | gate removed | **first passed** (the test had nobody in bed, so nothing would have happened anyway); the test now puts someone in bed in 2010; then failed |
| 9 | The phase offset never jumps | ramp in `phaseOffsetF`; every change is at most stepF from the device target | decide: "9. the phase offset moves at most one step..." (minute sweep over the night) | ramp removed (step at the midpoint) | failed |
| 10 | preWakeMaxF > maxDeltaF or maxDeltaF > 5 rejected | `SideAutopilotConfigSchema` (shared) | decide: "10. maxDeltaF above 5..." | pre-wake vs maxDelta refinement removed | failed |

Two rule guards beyond 6.7, also broken once:

| Rule | Guard | Broken how | Result |
|---|---|---|---|
| R3 cools once per new pair of elevated buckets (a 5-minute tick would otherwise re-trigger on the same two) | `lastTriggerBucketAt` | condition removed | "R3 ... once per new trigger" failed |
| R5 never warms above the alarm temperature | `byAlarmTemperature` cap | cap removed | "R5 never warms above the alarm temperature" failed |

Design choices that serve these requirements:
- Every change moves the target at most `stepF` from the device's current target, so no rule
  (phase, reactive, pre-wake, getting out of bed) can make a jump.
- Controller state is stored with every decision row, so a restart neither forgets an offset
  nor reapplies one; 6.7.5 reads the last row to decide whether Autopilot owns the current target.
- Autopilot is off by default per side, and with a failed legacy import it does not run at all.

Not yet evidence: every number in `PROFILE_PARAMETERS` is the plan's untuned starting point.
The replay tool (`node server/src/autopilot/replay.ts <copy of free-sleep.db> <from> <to>`) and
the P10-4 soak are how they get tuned.
