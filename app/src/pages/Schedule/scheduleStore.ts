// The Schedule page's unsaved edits: a whole schedules document, or undefined when nothing is
// edited and the page shows what the server has.
import type { DailySchedule, DayOfWeek, Schedules, Side } from '@free-sleep/shared';
import { create } from 'zustand';

type DayEdit = (schedule: DailySchedule) => DailySchedule;

type ScheduleDraftState = {
  draft: Schedules | undefined;
  /** Edits one day; `saved` is the starting point when nothing is edited yet. */
  editDay: (saved: Schedules, side: Side, day: DayOfWeek, edit: DayEdit) => void;
  /** Copies one day's schedule over other days of the same side. */
  copyDay: (saved: Schedules, side: Side, from: DayOfWeek, to: readonly DayOfWeek[]) => void;
  discard: () => void;
};

function withDays(
  schedules: Schedules,
  side: Side,
  days: readonly DayOfWeek[],
  schedule: (day: DayOfWeek) => DailySchedule,
): Schedules {
  const sideSchedule = { ...schedules[side] };
  for (const day of days) sideSchedule[day] = schedule(day);
  return side === 'left'
    ? { ...schedules, left: sideSchedule }
    : { ...schedules, right: sideSchedule };
}

export const useScheduleDraft = create<ScheduleDraftState>((set) => ({
  draft: undefined,
  editDay: (saved, side, day, edit) => {
    set(({ draft }) => {
      const base = draft ?? saved;
      return { draft: withDays(base, side, [day], () => edit(base[side][day])) };
    });
  },
  copyDay: (saved, side, from, to) => {
    set(({ draft }) => {
      const base = draft ?? saved;
      return { draft: withDays(base, side, to, () => structuredClone(base[side][from])) };
    });
  },
  discard: () => {
    set({ draft: undefined });
  },
}));
