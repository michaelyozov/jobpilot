import type { Application } from './api.ts';
import { today as dayOf } from '../../server/days.ts';
import { day } from './words.ts';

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
/** Whole days from one date to another. */
export const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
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
/** An interview was had and nothing was decided yet, as far as the list knows. */
export const waiting = (a: Application) => (a.stage === 'interview' || a.stage === 'test') && !!a.interviewOn;
/** Day 45 is over, so asking is fair. The day itself still belongs to the employer. */
export const overdue = (a: Application, today: string) => waiting(a) && !!a.replyBy && a.replyBy < today;
/** A question, not a demand. The student reads it, changes it and sends it on their own. */
export const politely = (a: Application, name: string): string =>
  `Hello,

Thank you again for the interview on ${day(a.interviewOn!, true)} for the ${a.title} role. I’m still interested. Could you tell me if a decision has been made?

Thank you${name ? `,\n${name}` : ''}`;
export interface Reminder {
  id: number;
  text: string;
  late: boolean;
  when: number;
}
/** A date some days later, like "2027-01-07". */
export const later = (date: string, n: number): string =>
  new Date(Date.parse(`${date}T12:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const when = (n: number) =>
  n < -1 ? `${-n} days ago` : n === -1 ? 'yesterday' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`;
/** What needs attention this week: next steps, saved jobs about to close, and silence for a while. */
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
      if (overdue(a, today))
        return [
          {
            id: a.jobId,
            text: `Over 45 days since your interview with ${a.company}. A polite question is fine`,
            late: false,
            when: 8,
          },
        ];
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

export interface Step {
  what: StageName;
  on: string;
}
/** What happened, oldest first, with days as they are where the students are. */
export function history(a: Application): Step[] {
  const steps = a.timeline.flatMap(({ at, what }): Step[] =>
    what in STAGE ? [{ what: what as StageName, on: dayOf(new Date(at)) }] : [],
  );
  // Jobs from before the timeline was kept still have the day they were saved.
  if (!steps.length) {
    steps.push({ what: 'saved', on: dayOf(new Date(a.savedAt)) });
    if (!['saved', 'applied'].includes(a.stage)) steps.push({ what: a.stage, on: steps[0]!.on });
  }
  if (a.appliedOn) {
    // The day they say they applied is right, even when they wrote it down later.
    const applied = steps.filter((s) => s.what === 'applied');
    if (applied.length === 1) applied[0]!.on = a.appliedOn;
    else if (!applied.length && a.stage !== 'saved') {
      const i = steps.findIndex((s) => s.what !== 'saved');
      steps.splice(i < 0 ? steps.length : i, 0, { what: 'applied', on: a.appliedOn });
    }
    if (steps[0]!.what === 'saved' && steps[0]!.on > a.appliedOn && steps.length > 1) steps.shift();
  }
  // The same goes for the interview, when they wrote it down after it happened.
  const met = steps.flatMap((s, i) => (s.what === 'interview' ? [i] : [])),
    i = met[0]!;
  if (a.interviewOn && met.length === 1 && a.interviewOn < steps[i]!.on && (!i || steps[i - 1]!.on <= a.interviewOn))
    steps[i]!.on = a.interviewOn;
  return steps;
}
export interface Next {
  text: string;
  /** Set only when there is a real date for it. */
  on: string | null;
  late: boolean;
  /** The person wrote it, or the post says so. Anything else is only a suggestion. */
  sure: boolean;
}
/** What comes after the last thing that happened. Null once it is over. */
export function comesNext(a: Application, today: string): Next | null {
  const idea = (text: string): Next => ({ text, on: null, late: false, sure: false });
  if (a.stage === 'closed') return null;
  if (a.nextStep || a.nextOn)
    return { text: a.nextStep || 'Next step', on: a.nextOn, late: !!a.nextOn && a.nextOn < today, sure: true };
  if (a.stage === 'saved')
    return a.closed
      ? idea('The post has closed')
      : a.deadline && a.deadline >= today
        ? { text: 'Apply by', on: a.deadline, late: false, sure: true }
        : idea('Apply when you’re ready');
  if (a.stage === 'applied') {
    const n = a.appliedOn ? days(a.appliedOn, today) : 0;
    return idea(n >= 14 ? `Quiet for ${n} days. A short follow up is fine` : 'Waiting to hear back');
  }
  if (waiting(a)) return idea(a.interviewOn! > today ? 'Get ready for the interview' : 'Waiting to hear back');
  return idea(a.stage === 'offer' ? 'Add the day they need an answer' : 'Add the date, and Today will remind you');
}
