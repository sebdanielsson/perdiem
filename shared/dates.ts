const DAY = 24 * 60 * 60 * 1000;

/** The date `days` after `date`. Both are YYYY-MM-DD, so time zones play no part. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}
