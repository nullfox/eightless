export const SIDES = ['right', 'left'] as const;

export const DAYS_OF_WEEK = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

/** Target temperatures are integer °F in the API. */
export const TEMPERATURE_F = { min: 55, max: 110 } as const;

/** Hardware temperature levels are integers; 0 is about 82.5 °F. */
export const TEMPERATURE_LEVEL = { min: -100, max: 100 } as const;

/** Wall-clock time of day, `HH:mm`, 24-hour. */
export const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
