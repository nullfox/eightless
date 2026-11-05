import type { DayOfWeek } from '@free-sleep/shared';

export const dayName = (day: DayOfWeek) => `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
export const shortDayName = (day: DayOfWeek) => dayName(day).slice(0, 3);

/** The order the page shows days in (the redesign's Mon–Sun). */
export const DAYS_FROM_MONDAY: readonly DayOfWeek[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];
