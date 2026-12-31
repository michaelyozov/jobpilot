import type { JobRow } from './api.ts';
import { lengthFits, WORK_LENGTHS } from '../../src/core/lengths.ts';
import { parsePlace, placeFit } from '../../src/core/places.ts';

export type View = 'new' | 'kept' | 'skipped';
export type Level = 'good' | 'ok' | 'weak';
export type Item = { head: string; count: number } | { head?: undefined; job: JobRow };
const DAY = 86_400_000;
export const GOOD = 70, OK = 45;

export const level = (n: number): Level => n >= GOOD ? 'good' : n >= OK ? 'ok' : 'weak';
export const viewOf = (j: JobRow): View | null => j.status === 'applied' || j.status === 'filtered' ? null : j.status === 'skipped' || j.status === 'closed' && !j.kept ? 'skipped' : j.kept ? 'kept' : 'new';

/** How the list is put in order, and what it is narrowed to. An empty choice means any. */
export const SORTS = { suggested: 'Suggested order', newest: 'Newest', closing: 'Closing soon', match: 'Best match' } as const;
export type Sort = keyof typeof SORTS;
export interface Look { sort: Sort; place: string; length: string; work: string; match: string }
export const PLAIN: Look = { sort: 'suggested', place: '', length: '', work: '', match: '' };
export const UNKNOWN = 'unknown', FILTERS = ['place', 'length', 'work', 'match'] as const;
export type Filter = typeof FILTERS[number];
/** The saved choice, or the usual one if what was saved makes no sense any more. */
export function readLook(saved: string | null): Look {
  try { const v = JSON.parse(saved ?? '{}'), text = (k: Filter) => typeof v?.[k] === 'string' ? v[k].slice(0, 80) : ''; return { sort: Object.hasOwn(SORTS, v?.sort) ? v.sort : 'suggested', place: text('place'), length: text('length'), work: text('work'), match: text('match') }; } catch { return { ...PLAIN }; }
}

const cities = new Map<string, string[]>(), GTA = { places: ['GTA'], remoteCountry: null };
/** The cities a job names, and GTA when one of them is in it. */
export function placesOf(locations: string[]): string[] {
  return [...new Set(locations.flatMap((l) => {
    let out = cities.get(l); if (out) return out;
    const p = parsePlace(l), name = p.names.find((n) => n !== p.region?.toLowerCase() && !/\b(area|gta|region|province|ontario|canada|locations?)\b/.test(n));
    out = [...(placeFit(l, GTA) === 'yes' ? ['GTA'] : []), ...(name ? [name.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase())] : [])];
    cities.set(l, out); return out;
  }))];
}
const best = (j: JobRow) => j.score ?? j.estimate ?? -1;
/** What a job is, for each filter. Empty means the post doesn't say. */
const IS: Record<Filter, (j: JobRow) => string[]> = {
  place: (j) => placesOf(j.locations),
  length: (j) => WORK_LENGTHS.filter((n) => j.lengths.length && lengthFits(j.lengths, [n])).map(String),
  work: (j) => j.work ? [j.work] : [],
  match: (j) => best(j) < 0 ? [] : [level(best(j))],
};
const passes = (j: JobRow, f: Filter, want: string) => { if (!want) return true; const is = IS[f](j); return want === UNKNOWN ? !is.length : is.includes(want); };
/** Every answer a filter could take for the jobs given, with how many have it. */
export function counted(jobs: JobRow[], look: Look, f: Filter): Map<string, number> {
  const out = new Map<string, number>();
  for (const j of jobs) if (FILTERS.every((x) => x === f || passes(j, x, look[x]))) { const is = IS[f](j); for (const v of is.length ? is : [UNKNOWN]) out.set(v, (out.get(v) ?? 0) + 1); }
  return out;
}

type Group = [string, (j: JobRow, now: number) => boolean];
const days = (from: number, to: number) => (to - from) / DAY, closed: Group = ['No longer open', (j) => j.status === 'closed'];
/** Each job goes to the first group that fits. `last` groups are shown after the others. */
const GROUPS: Record<Sort, { groups: Group[]; last: string[]; order: (a: JobRow, b: JobRow, head: string) => number }> = {
  suggested: { last: ['Closing date has passed', 'No longer open'], order: (a, b, head) => head === 'Closing soon' ? a.closesAt! - b.closesAt! || best(b) - best(a) : 0, groups: [closed,
    ['Resume ready', (j) => j.step === 'check' || j.step === 'open' || j.step === 'applied'],
    ['Closing date has passed', (j, now) => j.closesAt !== null && j.closesAt < now],
    ['Closing soon', (j, now) => j.closesAt !== null && j.closesAt < now + 21 * DAY && j.step !== 'add' && (j.score === null || j.score >= OK)],
    ['Good matches', (j) => j.score !== null && j.score >= GOOD], ['Worth a look', (j) => j.score !== null && j.score >= OK],
    ['Needs its description', (j) => j.step === 'add'], ['Being read', (j) => j.score === null], ['Weak matches', () => true]] },
  // Lists give a date without a time, so "today" can't be told from "yesterday" everywhere.
  newest: { last: ['Date not stated', 'No longer open'], order: (a, b) => (b.postedAt ?? 0) - (a.postedAt ?? 0) || best(b) - best(a), groups: [closed, ['Date not stated', (j) => j.postedAt === null], ['Last two days', (j, now) => days(j.postedAt!, now) < 2], ['Last seven days', (j, now) => days(j.postedAt!, now) < 7], ['Last 30 days', (j, now) => days(j.postedAt!, now) < 30], ['Older', () => true]] },
  closing: { last: ['No closing date stated', 'Closing date has passed', 'No longer open'], order: (a, b) => (a.closesAt ?? 0) - (b.closesAt ?? 0) || best(b) - best(a), groups: [closed, ['No closing date stated', (j) => j.closesAt === null], ['Closing date has passed', (j, now) => j.closesAt! < now], ['Closes in seven days', (j, now) => days(now, j.closesAt!) <= 7], ['Closes in 30 days', (j, now) => days(now, j.closesAt!) <= 30], ['Closes later', () => true]] },
  match: { last: ['Not rated yet', 'No longer open'], order: (a, b) => best(b) - best(a), groups: [closed, ['Not rated yet', (j) => best(j) < 0], ['Good matches', (j) => best(j) >= GOOD], ['Okay matches', (j) => best(j) >= OK], ['Weak matches', () => true]] },
};
/** The list as shown. `hits` are jobs whose description has the words searched for. */
export function arrange(jobs: JobRow[], view: View, find: string, now: number, look: Look = PLAIN, hits?: ReadonlySet<number>): Item[] {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean), { groups, last, order } = GROUPS[look.sort], in_ = new Map<string, JobRow[]>(groups.map(([head]) => [head, []]));
  if (view === 'skipped') in_.set('Skipped or closed', []);
  for (const j of jobs) {
    if (viewOf(j) !== view || !FILTERS.every((f) => passes(j, f, look[f]))) continue;
    const text = `${j.company} ${j.title} ${j.locations.join(' ')}`.toLowerCase();
    if (words.every((w) => text.includes(w)) || hits?.has(j.id)) in_.get(view === 'skipped' ? 'Skipped or closed' : groups.find(([, f]) => f(j, now))![0])!.push(j);
  }
  const heads = [...in_.keys()];
  return [...heads.filter((h) => !last.includes(h)), ...last].flatMap((head) => { const l = in_.get(head)!; return l.length ? [{ head, count: l.length }, ...l.sort((a, b) => order(a, b, head)).map((job) => ({ job }))] : []; });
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
