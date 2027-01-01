import type { JobCard } from './api.ts';

/** Workterm has something to say about it. A visitor has no answers yet, so for them the post has to say something. */
const readable = (j: JobCard) =>
  j.verdict
    ? j.verdict.answer !== 'check' || j.verdict.reasons.length > 0
    : !!(j.term || j.pay || j.work || j.months.length);
/**
 * The job that is open before anyone picks one: the first they may be able to take, or else the first that could be read.
 * Only from the few at the top, so it's on screen in the list too. The order never changes.
 */
export function opening(jobs: JobCard[]): JobCard | undefined {
  const top = jobs.slice(0, 8).filter(readable);
  return top.find((j) => j.verdict?.answer !== 'cannot') ?? top[0] ?? jobs[0];
}
