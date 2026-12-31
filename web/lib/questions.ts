import type { Setup } from './api.ts';

export type Key = keyof Setup;
interface Base {
  key: Key;
  ask: string;
  /** The same thing in a few words, for the list of what they told us. */
  short: string;
  /** Why it is asked. Always shown next to the question. */
  why: string;
}
type Option = readonly [value: string | number | boolean, say: string];
export type Question =
  (Base & { type: 'one' | 'many'; options: readonly Option[] }) | (Base & { type: 'month'; options?: undefined });

const YEARS = ['First', 'Second', 'Third', 'Fourth', 'Fifth or later'];
/** Most useful first, so stopping early still helps. */
export const questions = (places: string[], terms: string[]): Question[] => [
  {
    key: 'terms',
    type: 'many',
    ask: 'Which terms are you free?',
    short: 'Free',
    why: 'Jobs in other terms get marked, so you don’t read them for nothing.',
    options: terms.map((t) => [t, t]),
  },
  {
    key: 'places',
    type: 'many',
    ask: 'Where can you work?',
    short: 'Places',
    why: 'A job in Calgary is no use if you can’t move there.',
    options: places.map((p) => [p, p]),
  },
  {
    key: 'year',
    type: 'one',
    ask: 'What year are you in now?',
    short: 'Year',
    why: 'Some posts only take third or fourth years.',
    options: YEARS.map((y, i) => [i + 1, y]),
  },
  {
    key: 'coop',
    type: 'one',
    ask: 'Are you in a co-op program at your school?',
    short: 'Co-op program',
    why: 'Some jobs are only for students in one.',
    options: [
      [true, 'Yes'],
      [false, 'No'],
    ],
  },
  {
    key: 'months',
    type: 'many',
    ask: 'How long can you work?',
    short: 'Length',
    why: 'Many posts want 8 months or more.',
    options: [4, 8, 12, 16].map((n) => [n, `${n} months`]),
  },
  {
    key: 'graduates',
    type: 'month',
    ask: 'When do you graduate?',
    short: 'Graduating',
    why: 'Some posts need you back in school after the job.',
  },
  {
    key: 'languages',
    type: 'many',
    ask: 'Which can you work in?',
    short: 'Languages',
    why: 'Some jobs need French.',
    options: [
      ['English', 'English'],
      ['French', 'French'],
    ],
  },
  {
    key: 'licence',
    type: 'one',
    ask: 'Can you drive on your own?',
    short: 'Driver’s licence',
    why: 'Site and field jobs often need a licence.',
    options: [
      [true, 'Yes, I have a licence'],
      [false, 'No'],
    ],
  },
  {
    key: 'status',
    type: 'one',
    ask: 'Which fits you in Canada?',
    short: 'Working in Canada',
    why: 'Some jobs need a citizen or a permanent resident. This stays on your account. It’s never sent to the AI, and it never changes the order of jobs.',
    options: [
      ['citizen', 'Citizen'],
      ['resident', 'Permanent resident'],
      ['permit', 'Study or work permit'],
      ['other', 'Something else'],
    ],
  },
];
export const answered = (a: Setup, k: Key): boolean => {
  const v = a[k];
  return Array.isArray(v) ? v.length > 0 : v !== null;
};
export const month = (ym: string): string =>
  new Date(`${ym}-15T12:00Z`).toLocaleDateString('en-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Their answer in words, or null when they haven't said. */
export function said(q: Question, a: Setup): string | null {
  if (!answered(a, q.key)) return null;
  const v = a[q.key];
  if (q.type === 'month') return month(String(v));
  if (Array.isArray(v)) return v.map((x) => q.options.find(([o]) => o === x)?.[1] ?? String(x)).join(', ');
  const top = q.key === 'year' ? Math.min(Number(v), 5) : v;
  return (q.options.find(([o]) => o === top)?.[1] ?? String(v)).replace(/, I have a licence$/, '');
}
/** The month a degree ends, when the resume says so in plain words like "Sept 2025 to Apr 2029". */
export function endOf(dates: string): string | null {
  const all = [...dates.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (20\d\d)\b/gi)],
    m = all.at(-1);
  if (!m || !dates.trim().endsWith(m[0])) return null;
  const n = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
    m[1]!.toLowerCase(),
  );
  return `${m[2]}-${String(n + 1).padStart(2, '0')}`;
}
