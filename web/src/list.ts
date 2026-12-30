import type { JobRow } from './api.ts';

export type View = 'new' | 'kept' | 'skipped';
export type Level = 'good' | 'ok' | 'weak';
export type Item = { head: string; count: number } | { head?: undefined; job: JobRow };
const DAY = 86_400_000;
export const GOOD = 70, OK = 45;

export const level = (n: number): Level => n >= GOOD ? 'good' : n >= OK ? 'ok' : 'weak';
export const viewOf = (j: JobRow): View | null => j.status === 'applied' || j.status === 'filtered' ? null : j.status === 'skipped' || j.status === 'closed' ? 'skipped' : j.kept ? 'kept' : 'new';

const GROUPS: [string, (j: JobRow, now: number) => boolean][] = [
  ['Resume ready', (j) => j.step === 'check' || j.step === 'open' || j.step === 'applied'],
  ['Closing date has passed', (j, now) => j.closesAt !== null && j.closesAt < now],
  ['Closing soon', (j, now) => j.closesAt !== null && j.closesAt < now + 21 * DAY && j.step !== 'add' && (j.score === null || j.score >= OK)],
  ['Good matches', (j) => j.score !== null && j.score >= GOOD],
  ['Worth a look', (j) => j.score !== null && j.score >= OK],
  ['Needs its description', (j) => j.step === 'add'],
  ['Being read', (j) => j.score === null],
  ['Weak matches', () => true],
];
const LAST = 1, ORDER = GROUPS.map((_, i) => i).filter((i) => i !== LAST).concat(LAST);

/** The list as shown: groups in order, the best job first in each. */
export function arrange(jobs: JobRow[], view: View, find: string, now: number): Item[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), groups = GROUPS.map(() => [] as JobRow[]);
  for (const j of jobs) {
    if (viewOf(j) !== view) continue;
    const text = `${j.company} ${j.title} ${j.locations.join(' ')}`.toLowerCase();
    if (words.every((w) => text.includes(w))) groups[view === 'skipped' ? 0 : GROUPS.findIndex(([, f]) => f(j, now))]!.push(j);
  }
  const best = (j: JobRow) => j.score ?? j.estimate ?? -1;
  groups[2]!.sort((a, b) => a.closesAt! - b.closesAt! || best(b) - best(a));
  return ORDER.flatMap((i) => groups[i]!.length ? [{ head: view === 'skipped' ? 'Skipped or closed' : GROUPS[i]![0], count: groups[i]!.length }, ...groups[i]!.map((job) => ({ job }))] : []);
}
export const jobsIn = (items: Item[]): JobRow[] => items.flatMap((x) => x.head === undefined ? [x.job] : []);

/** After a job leaves the list, the one that takes its place: the next one down, or the one above at the end. */
export function after(list: JobRow[], id: number): number | undefined { const i = list.findIndex((j) => j.id === id); return (list[i + 1] ?? list[i - 1])?.id; }

export const ROW = 48, HEAD = 30;
export interface Slice { from: number; to: number; before: number; total: number; topOf: (index: number) => number }
/** Which items are on screen, so only those are drawn. `extra` items are drawn on each side to keep scrolling smooth. */
export function slice(items: Item[], top: number, height: number, extra = 6): Slice {
  const at = [0]; for (const x of items) at.push(at[at.length - 1]! + (x.head === undefined ? ROW : HEAD));
  const find = (y: number) => { let lo = 0, hi = items.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (at[mid + 1]! <= y) lo = mid + 1; else hi = mid; } return lo; };
  const from = Math.max(0, find(top) - extra), to = Math.min(items.length, find(top + height) + 1 + extra);
  return { from, to, before: at[from]!, total: at[items.length]!, topOf: (i) => at[i]! };
}
