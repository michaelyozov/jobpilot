/** Whole days between a date and today, by the calendar. Lists give a day with no time, which arrives as midnight in London. */
export function daysSince(iso: string, now: Date): number {
  const t = new Date(iso),
    from = /T00:00:00(\.000)?Z$/.test(iso)
      ? new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())
      : new Date(t.getFullYear(), t.getMonth(), t.getDate());
  return Math.max(
    0,
    Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - from.getTime()) / 86_400_000),
  );
}
/** Today's date where the students are, so limits start again at midnight and not at 7 in the evening. */
export const today = (now: Date): string => now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
/** A day some days after another, both like "2027-01-31". */
export const later = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
