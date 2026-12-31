import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { after, arrange, counted, FILTERS, HEAD, jobsIn, PLAIN, placesOf, readLook, ROW, slice, SORTS, UNKNOWN, viewOf, type Item, type Look, type Sort } from '../web/src/list.ts';
import { EVERYTHING, readSift, sift, weeks, type App } from '../web/src/history.ts';
import type { JobRow } from '../web/src/api.ts';

const NOW = Date.UTC(2026, 11, 30), DAY = 86_400_000;
const job = fc.record({ status: fc.constantFrom('discovered', 'described', 'scored', 'tailored', 'needs_description', 'failed', 'skipped', 'applied', 'closed'), kept: fc.boolean(), score: fc.option(fc.integer({ min: 0, max: 100 })), estimate: fc.option(fc.integer({ min: 0, max: 100 })),
  closesAt: fc.option(fc.integer({ min: NOW - 30 * DAY, max: NOW + 90 * DAY })), step: fc.constantFrom(null, 'add', 'reading', 'make', 'making', 'check', 'open', 'applied'), company: fc.constantFrom('Acme', 'Bolt', 'Çelik') });
const many = fc.array(job, { maxLength: 60 }).map((a) => a.map((x, id) => ({ ...x, id, title: 'Intern', locations: ['Toronto'], lengths: [], work: null, postedAt: null }) as unknown as JobRow));

test('every job is listed exactly once, in the view it belongs to', async () => {
  await fc.assert(fc.property(many, (jobs) => {
    const shown = (['new', 'kept', 'skipped'] as const).flatMap((v) => jobsIn(arrange(jobs, v, '', NOW)).map((j) => { assert.equal(viewOf(j), v); return j.id; }));
    assert.deepEqual(shown.sort((a, b) => a - b), jobs.filter((j) => j.status !== 'applied').map((j) => j.id));
  }));
});

test('searching never adds a job and always finds the company', async () => {
  await fc.assert(fc.property(many, (jobs) => {
    const all = jobsIn(arrange(jobs, 'new', '', NOW)), found = jobsIn(arrange(jobs, 'new', 'toronto  ACME', NOW));
    assert.deepEqual(new Set(found), new Set(all.filter((j) => j.company === 'Acme')));
  }));
});

test('whatever the scroll position, everything on screen is drawn and little else', async () => {
  const items = fc.array(fc.boolean(), { minLength: 1, maxLength: 400 }).map((a) => a.map((h) => (h ? { head: 'x', count: 1 } : { job: {} }) as Item));
  await fc.assert(fc.property(items, fc.integer({ min: 0, max: 25_000 }), fc.integer({ min: 100, max: 1500 }), (list, scroll, height) => {
    const tall = (i: number) => list[i]!.head === undefined ? ROW : HEAD, s = slice(list, scroll, height); let y = 0;
    list.forEach((_, i) => { assert.equal(s.topOf(i), y); const visible = y < scroll + height && y + tall(i) > scroll; if (visible) assert.ok(i >= s.from && i < s.to); y += tall(i); });
    assert.equal(s.total, y); assert.ok(s.to - s.from <= height / HEAD + 16);
  }));
});

test('a job already rated as weak is not pushed to the top because it closes soon', () => {
  const j = (id: number, score: number | null) => ({ id, score, estimate: null, status: 'scored', kept: false, closesAt: NOW + DAY, step: 'make', company: 'A', title: 'x', locations: [], lengths: [], work: null, postedAt: null }) as unknown as JobRow;
  assert.deepEqual(arrange([j(1, 20), j(2, 80), j(3, null)], 'new', '', NOW).map((x) => x.head ?? x.job!.id), ['Closing soon', 2, 3, 'Weak matches', 1]);
});

test('after a job leaves, the next one down takes its place, or the one above at the end', () => {
  const l = [1, 2, 3].map((id) => ({ id }) as JobRow);
  assert.deepEqual([after(l, 1), after(l, 2), after(l, 3), after([l[0]!], 1)], [2, 3, 2, undefined]);
});

const row = (id: number, o: Partial<JobRow> = {}) => ({ id, company: 'A', title: 'x', status: 'scored', kept: false, score: 50, estimate: null, closesAt: null, postedAt: NOW - id * DAY, step: 'make', locations: ['Toronto, ON'], lengths: [], work: null, ...o }) as unknown as JobRow;
const shown = (jobs: JobRow[], o: Partial<Look> = {}, view: 'new' | 'kept' | 'skipped' = 'new') => arrange(jobs, view, '', NOW, { ...PLAIN, ...o }).map((x) => x.head ?? x.job!.id);

test('sorting: newest, closing soon and best match, with what is not stated at the end', () => {
  const jobs = [row(1, { postedAt: null, closesAt: NOW + 3 * DAY, score: 20 }), row(2, { postedAt: NOW - 20 * DAY, closesAt: NOW - DAY, score: 90 }), row(3, { postedAt: NOW - DAY, score: null, estimate: 75 }), row(4, { postedAt: NOW - 3 * DAY, closesAt: NOW + 20 * DAY, score: null })];
  assert.deepEqual(shown(jobs, { sort: 'newest' }), ['Last two days', 3, 'Last seven days', 4, 'Last 30 days', 2, 'Date not stated', 1]);
  assert.deepEqual(shown(jobs, { sort: 'closing' }), ['Closes in seven days', 1, 'Closes in 30 days', 4, 'No closing date stated', 3, 'Closing date has passed', 2]);
  assert.deepEqual(shown(jobs, { sort: 'match' }), ['Good matches', 2, 3, 'Weak matches', 1, 'Not rated yet', 4]);
});

test('filters: place, length, work type and match, and a choice for what is not stated', () => {
  const jobs = [row(1, { locations: ['Markham, ON'], lengths: [4], work: 'hybrid', score: 80 }), row(2, { locations: ['Ottawa, ON', 'Toronto, ON'], lengths: [12, 16], work: 'remote' }), row(3, { locations: ['Canada'], score: null })];
  const only = (o: Partial<Look>) => jobsIn(arrange(jobs, 'new', '', NOW, { ...PLAIN, ...o })).map((j) => j.id).sort();
  assert.deepEqual([only({ place: 'GTA' }), only({ place: 'Ottawa' }), only({ place: UNKNOWN })], [[1, 2], [2], [3]]);
  assert.deepEqual([only({ length: '4' }), only({ length: '16' }), only({ length: UNKNOWN })], [[1], [2], [3]]);
  assert.deepEqual([only({ work: 'hybrid' }), only({ work: UNKNOWN }), only({ match: 'good' }), only({ match: UNKNOWN })], [[1], [3], [1], [3]]);
  assert.deepEqual(only({ place: 'GTA', work: 'remote' }), [2]);
});

test('sorting never loses or adds a job, and every count beside a filter is what choosing it shows', async () => {
  const full = fc.array(fc.record({ postedAt: fc.option(fc.integer({ min: NOW - 60 * DAY, max: NOW })), closesAt: fc.option(fc.integer({ min: NOW - 9 * DAY, max: NOW + 60 * DAY })), score: fc.option(fc.integer({ min: 0, max: 100 })), estimate: fc.option(fc.integer({ min: 0, max: 100 })), work: fc.constantFrom(null, 'remote', 'hybrid', 'onsite'), lengths: fc.constantFrom([], [4], [8, 12], [16]), locations: fc.constantFrom([], ['Toronto, ON'], ['Ottawa, ON', 'Markham']), status: fc.constantFrom('scored', 'closed'), kept: fc.boolean() }), { minLength: 1, maxLength: 40, size: 'max' });
  await fc.assert(fc.property(full, fc.constantFrom(...Object.keys(SORTS) as Sort[]), fc.constantFrom('', 'GTA', 'Ottawa'), fc.constantFrom('', 'hybrid', UNKNOWN), (list, sort, place, work) => {
    const jobs = list.map((x, id) => row(id, x as unknown as Partial<JobRow>)), ids = (o: Partial<Look>) => jobsIn(arrange(jobs, 'new', '', NOW, { ...PLAIN, sort, ...o })).map((j) => j.id).sort((a, b) => a - b), mine = jobs.filter((j) => viewOf(j) === 'new');
    assert.deepEqual(ids({}), mine.map((j) => j.id));
    for (const f of FILTERS) for (const [v, n] of counted(mine, { ...PLAIN, place, work }, f)) assert.equal(ids({ place, work, [f]: v }).length, n, `${f} ${v}`);
  }));
});

test('a kept job that closed stays under Kept, marked, instead of moving to Skipped', () => {
  assert.deepEqual(shown([row(1, { kept: true }), row(2, { kept: true, status: 'closed' }), row(3, { status: 'closed' })], {}, 'kept'), ['Worth a look', 1, 'No longer open', 2]);
});

test('places are named by city, whatever the list calls them', () => {
  assert.deepEqual(placesOf(['Toronto, ON, Canada', 'Toronto ON']), ['GTA', 'Toronto']); assert.deepEqual(placesOf(['Montréal, QC']), ['Montreal']); assert.deepEqual(placesOf(['Remote in Canada', 'Ontario', 'Multiple Locations']), []); assert.deepEqual(placesOf(['Greater Toronto Area']), ['GTA']);
});

test('a description match shows a job whose title does not have the word', () => {
  assert.deepEqual(jobsIn(arrange([row(1), row(2)], 'new', 'python', NOW, PLAIN, new Set([2]))).map((j) => j.id), [2]);
});

test('saved choices that make no sense fall back to the usual ones', () => {
  for (const bad of [null, '', '{', 'null', '[]', '{"sort":"toString","place":5,"order":"constructor","stage":"x"}']) { assert.deepEqual(readLook(bad), PLAIN); assert.deepEqual(readSift(bad), EVERYTHING); }
  assert.deepEqual(readLook('{"sort":"newest","place":"Ottawa"}'), { ...PLAIN, sort: 'newest', place: 'Ottawa' });
});

const app = (jobId: number, company: string, appliedAt: number, o: Partial<App> = {}) => ({ jobId, company, title: 'Intern', url: '', stage: 'applied', appliedAt, updatedAt: appliedAt, notes: '', history: [], logo: null, ...o }) as App;
test('applications sort and filter by date, company and stage', () => {
  const l = [app(1, 'bolt', NOW - 40 * DAY, { updatedAt: NOW }), app(2, 'Acme', NOW - DAY, { stage: 'interview' }), app(3, 'Çelik', NOW - 9 * DAY)], ids = (o: Partial<typeof EVERYTHING>) => sift(l, { ...EVERYTHING, ...o }, NOW).map((a) => a.jobId);
  assert.deepEqual([ids({}), ids({ order: 'newest' }), ids({ order: 'oldest' }), ids({ order: 'company' }), ids({ order: 'stage' })], [[1, 2, 3], [2, 3, 1], [1, 3, 2], [2, 1, 3], [3, 1, 2]]);
  assert.deepEqual([ids({ stage: 'interview' }), ids({ since: '30' }), ids({ find: 'celik' })], [[2], [2, 3], [3]]);
});

test('weeks start on Monday, and every recent application is counted once, even when the clocks change', () => {
  const wed = new Date(2026, 10, 4, 12).getTime(), at = (m: number, d: number, h = 0, min = 0) => new Date(2026, m, d, h, min).getTime();
  const w = weeks([app(1, 'a', at(10, 2)), app(2, 'b', at(10, 1, 23, 59)), app(3, 'c', at(9, 26)), app(4, 'd', at(9, 25, 23, 59))], wed, 3);
  assert.deepEqual(w.map((x) => [new Date(x.from).toLocaleDateString('en-CA'), x.count]), [['2026-11-02', 1], ['2026-10-26', 2], ['2026-10-19', 1]]);
});
