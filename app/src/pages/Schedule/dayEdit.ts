import type { DailySchedule } from '@free-sleep/shared';

/** How the sections change the selected day: a pure function from the day to its new version. */
export type EditDay = (edit: (schedule: DailySchedule) => DailySchedule) => void;
