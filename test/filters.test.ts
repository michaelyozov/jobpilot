import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { NOTHING_SAID } from '../server/setup.ts';
import { takeDetail } from '../server/store.ts';
import { engine, listing } from './engine.ts';

const post = (extra: string) => `Requirements\n\n- Python\n\n${extra}`;
async function eight(t: test.TestContext) {
  const e = await engine(t);
  await e.scan([
    listing(1, { locations: ['Toronto, ON, Canada'], terms: ['Summer 2027'], lengths: [4] }),
    listing(2, { locations: ['Montréal, QC, Canada'], terms: ['Fall 2027'], lengths: [8] }),
    listing(3, { locations: ['Edmonton, AB, Canada'], terms: ['Winter 2027', 'Summer 2027'], lengths: [4, 8] }),
    listing(4, { locations: ['Toronto, ON, Canada', 'Montréal, QC, Canada'], terms: ['Fall 2027'], lengths: [16] }),
    listing(5, { locations: ['Canada'], terms: [], lengths: [] }),
    listing(6, { locations: ['Remote, Canada'], terms: ['Winter 2027'], lengths: [13] }),
  ]);
  const say = ['Work type: Hybrid', 'This role is fully remote.', 'Pay: $30 per hour', 'Work type: Hybrid', '', ''];
  for (const [i, s] of say.entries()) await takeDetail(e.db, i + 1, post(s), e.now());
  return e;
}
const ids = (r: any): number[] => r.data.jobs.map((j: any) => j.id).sort();

test('one filter takes several choices, and any of them will do', async (t) => {
  const e = await eight(t),
    a = e.browser();
  const only = async (q: string) => ids(await a('GET', `/jobs?${q}`));
  const quebec = await only('place=Quebec'),
    alberta = await only('place=Alberta');
  assert.ok(quebec.includes(2) && !quebec.includes(3));
  assert.deepEqual(await only('place=Quebec,Alberta'), [...new Set([...quebec, ...alberta])].sort());
  assert.deepEqual(await only('term=Fall 2027,Winter 2027'), [2, 3, 4, 5, 6], 'a job that names no term stays');
  assert.deepEqual(await only('months=8,16'), [2, 3, 4, 5, 6]);
  assert.deepEqual(await only('term=Fall 2027&place=Ontario&months=16'), [4, 5], 'different filters all have to fit');
  assert.deepEqual(await only('place='), [1, 2, 3, 4, 5, 6], 'nothing chosen is no filter');
  for (const bad of ['months=four', 'months=4,99', 'work=Sometimes'])
    assert.equal((await a('GET', `/jobs?${bad}`)).status, 400, bad);
});
test('each count is the number of jobs that say it, with the other filters on', async (t) => {
  const e = await eight(t),
    a = e.browser();
  const all = (await a('GET', '/counts')).data;
  assert.deepEqual(all.term, { 'Winter 2027': 2, 'Summer 2027': 2, 'Fall 2027': 2 });
  assert.deepEqual(all.months, { 4: 2, 8: 2, 16: 2 });
  assert.equal(all.work.Hybrid, 2);
  assert.equal(all.pay, 1);
  assert.equal(all.take, null, 'nothing is known about a visitor');
  assert.ok(!Object.keys(all.place).some((k) => k.startsWith('?')));
  const fall = (await a('GET', '/counts?term=Fall 2027')).data;
  assert.deepEqual(fall.term, all.term, 'a filter never hides its own other choices');
  assert.equal(fall.place.Quebec, 2);
  assert.equal(fall.place.Alberta, undefined);
});
test('a count always matches the list, less the jobs that don’t say', async (t) => {
  const e = await eight(t),
    a = await e.person('ana');
  await a('PUT', '/setup', { ...NOTHING_SAID, places: ['Ontario'] });
  const pick = (all: string[]) => fc.subarray(all).map((x) => x.join(','));
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        place: pick(['Ontario', 'Quebec', 'Alberta']),
        term: pick(['Winter 2027', 'Summer 2027', 'Fall 2027']),
        months: pick(['4', '8', '16']),
        work: pick(['Hybrid', 'Remote']),
        take: fc.constantFrom('', 'yes'),
      }),
      async (f) => {
        const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v)),
          counts = (await a('GET', `/counts?${q}`)).data;
        const names = { place: 'place', term: 'term', months: 'length', work: 'work type' } as const;
        for (const k of ['place', 'term', 'months', 'work'] as const)
          for (const v of { place: ['Quebec'], term: ['Fall 2027'], months: ['16'], work: ['Hybrid'] }[k]) {
            const one = new URLSearchParams(q);
            one.set(k, v);
            const { jobs } = (await a('GET', `/jobs?${one}`)).data;
            assert.equal(
              jobs.filter((j: any) => !j.unsure.includes(names[k])).length,
              counts[k][v] ?? 0,
              `${k} ${v} with ${q}`,
            );
          }
        const mine = new URLSearchParams(q);
        mine.set('take', 'yes');
        assert.equal((await a('GET', `/jobs?${mine}`)).data.total, counts.take);
      },
    ),
    { numRuns: 25 },
  );
});
test('a kept search counts new jobs until I open it, and is only mine', async (t) => {
  const e = await eight(t),
    a = await e.person('ana'),
    b = await e.person('bo');
  assert.equal((await e.browser()('GET', '/searches')).status, 401);
  for (const query of ['', 'work=Sometimes', 'nonsense=1'])
    assert.equal((await a('POST', '/searches', { name: 'x', query })).status, 400, query);

  const kept = (await a('POST', '/searches', { name: 'Fall in Quebec', query: 'term=Fall+2027&place=Quebec' })).data;
  const again = (await a('POST', '/searches', { name: 'Quebec, fall', query: 'place=Quebec&term=Fall+2027' })).data;
  assert.equal(again.id, kept.id, 'the same search in another order is not kept twice');
  assert.equal((await a('GET', '/searches')).data[0].fresh, 0);

  e.pass(3_600_000);
  await e.scan([listing(7, { locations: ['Québec, QC, Canada'], terms: ['Fall 2027'] }), listing(8)]);
  assert.equal((await a('GET', '/searches')).data[0].fresh, 1);

  assert.deepEqual((await b('GET', '/searches')).data, []);
  await b('POST', `/searches/${kept.id}/seen`);
  await b('DELETE', `/searches/${kept.id}`);
  assert.equal((await a('GET', '/searches')).data[0].fresh, 1, 'nobody else can touch it');

  await a('POST', `/searches/${kept.id}/seen`);
  assert.equal((await a('GET', '/searches')).data[0].fresh, 0);
  await a('DELETE', `/searches/${kept.id}`);
  assert.deepEqual((await a('GET', '/searches')).data, []);
});
