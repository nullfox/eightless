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

/** Franken commands device.rawCommand may send (the old /execute route's table). */
export const FRANKEN_COMMAND_NAMES = [
  'HELLO',
  'SET_TEMP',
  'SET_ALARM',
  'ALARM_LEFT',
  'ALARM_RIGHT',
  'SET_SETTINGS',
  'LEFT_TEMP_DURATION',
  'RIGHT_TEMP_DURATION',
  'TEMP_LEVEL_LEFT',
  'TEMP_LEVEL_RIGHT',
  'PRIME',
  'DEVICE_STATUS',
  'ALARM_CLEAR',
] as const;

/** The fork's GitHub repository. `OWNER/eightless` is a placeholder until the repo exists. */
export const GITHUB_REPO = 'OWNER/eightless';
