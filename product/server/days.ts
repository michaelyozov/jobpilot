/** Whole days between a date and today, by the calendar. Lists give a day with no time, which arrives as midnight in London. */
export function daysSince(iso: string, now: Date): number {
  const t = new Date(iso), from = /T00:00:00(\.000)?Z$/.test(iso) ? new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) : new Date(t.getFullYear(), t.getMonth(), t.getDate());
  return Math.max(0, Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - from.getTime()) / 86_400_000));
}
