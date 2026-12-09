/**
 * A trip runs on one table for days, so the counts reset each night. A
 * "night" runs from 6 AM to 6 AM local time: a 1 AM shot still belongs to the
 * night before.
 */
export const NIGHT_STARTS_AT_HOUR = 6;

/** When the night containing `time` began. */
export function nightStart(time: number): number {
  const date = new Date(time);
  date.setHours(NIGHT_STARTS_AT_HOUR, 0, 0, 0);
  if (date.getTime() > time) date.setDate(date.getDate() - 1);
  return date.getTime();
}

/** "Friday night", named for the evening it started on. */
export function nightLabel(start: number): string {
  return `${new Date(start).toLocaleDateString([], { weekday: 'long' })} night`;
}

/** Each night anything happened in, oldest first, as its start time. */
export function nightsOf(times: number[]): number[] {
  return [...new Set(times.map(nightStart))].sort((a, b) => a - b);
}
