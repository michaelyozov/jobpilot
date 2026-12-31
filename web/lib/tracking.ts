import type { Application } from './api.ts';

export const STAGE = {
  saved: 'Saved',
  applied: 'Applied',
  test: 'Online test',
  interview: 'Interview',
  offer: 'Offer',
  closed: 'Closed',
} as const;
export type StageName = keyof typeof STAGE;
export const STAGES = Object.keys(STAGE) as StageName[];
export const SORTS = { applied: 'Date applied', next: 'Next date', stage: 'Stage', company: 'Company' } as const;
export type Sort = keyof typeof SORTS;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const last = <T>(a: T | null, b: T | null, by: (a: T, b: T) => number) =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : by(a, b);
/** Newest application first, soonest date first. Rows without a date go last. */
export function sorted(all: Application[], by: Sort): Application[] {
  const text = (a: string, b: string) => a.localeCompare(b),
    rank = (a: Application) => STAGES.indexOf(a.stage);
  return [...all].sort(
    (a, b) =>
      (by === 'applied'
        ? last(a.appliedOn, b.appliedOn, (x, y) => text(y, x))
        : by === 'next'
          ? last(a.nextOn, b.nextOn, text)
          : by === 'stage'
            ? (rank(a) === 5 ? 9 : -rank(a)) - (rank(b) === 5 ? 9 : -rank(b))
            : text(a.company, b.company)) || text(b.savedAt, a.savedAt),
  );
}
export interface Reminder {
  id: number;
  text: string;
  late: boolean;
  when: number;
}
const when = (n: number) =>
  n < -1 ? `${-n} days ago` : n === -1 ? 'yesterday' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
/** What needs attention this week: next steps, saved jobs about to close, and silence for two weeks. */
export function reminders(all: Application[], today: string): Reminder[] {
  return all
    .filter((a) => a.stage !== 'closed')
    .flatMap((a): Reminder[] => {
      if (a.nextOn) {
        const n = days(today, a.nextOn);
        return n <= 7
          ? [{ id: a.jobId, text: `${a.nextStep || 'Next step'} for ${a.company}, ${when(n)}`, late: n < 0, when: n }]
          : [];
      }
      if (a.stage === 'saved' && a.deadline && !a.closed) {
        const n = days(today, a.deadline);
        return n >= 0 && n <= 7
          ? [{ id: a.jobId, text: `${a.company} closes ${when(n)}, and you haven’t applied`, late: n < 2, when: n }]
          : [];
      }
      if (a.stage === 'applied' && a.appliedOn && days(a.appliedOn, today) >= 14)
        return [
          {
            id: a.jobId,
            text: `No news from ${a.company} since you applied ${days(a.appliedOn, today)} days ago. A short follow up is fine`,
            late: false,
            when: 8,
          },
        ];
      return [];
    })
    .sort((a, b) => a.when - b.when);
}
