import test from 'node:test';
import { takeDetail } from '../server/store.ts';
import assert from 'node:assert/strict';
import { reminders, sorted } from '../web/lib/tracking.ts';
import type { Application } from '../web/lib/api.ts';
import { engine, listing } from './engine.ts';

test('save, apply, change, remove, and only my own', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1), listing(2)]);
  const a = await e.person('ana'),
    b = await e.person('bo');
  await a('PUT', '/applications/1', { stage: 'saved' });
  assert.equal((await a('GET', '/jobs/1')).data.stage, 'saved');
  await a('PUT', '/applications/1', { stage: 'applied' });
  let one = (await a('GET', '/applications')).data.all[0];
  assert.equal(one.appliedOn, '2026-12-30', 'the day fills itself in');
  await a('PUT', '/applications/1', {
    stage: 'interview',
    nextStep: 'Phone interview',
    nextOn: '2027-01-05',
    seenCount: 0,
  });
  e.pass(48 * 3_600_000);
  await a('PUT', '/applications/1', { notes: 'Ask about the team' });
  one = (await a('GET', '/applications')).data.all[0];
  assert.deepEqual(
    [one.stage, one.appliedOn, one.nextStep, one.nextOn, one.notes, one.seenCount],
    ['interview', '2026-12-30', 'Phone interview', '2027-01-05', 'Ask about the team', 0],
  );
  assert.deepEqual((await b('GET', '/applications')).data.all, []);
  await b('DELETE', '/applications/1');
  assert.equal((await a('GET', '/applications')).data.all.length, 1);
  assert.equal((await e.browser()('GET', '/applications')).status, 401);
  assert.equal((await a('PUT', '/applications/99', { stage: 'saved' })).status, 404);
  for (const bad of [{ nextOn: '2027-02-31' }, { stage: 'hired' }, { seenCount: -1 }])
    assert.equal((await a('PUT', '/applications/1', bad)).status, 400, JSON.stringify(bad));
  await a('DELETE', '/applications/1');
  assert.equal((await a('GET', '/applications')).data.all.length, 0);
});
test('the day is the day in Ontario, not in London', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1)]);
  const a = await e.person('ana');
  e.pass(11 * 3_600_000);
  assert.equal(e.now().getUTCDate(), 31);
  await a('PUT', '/applications/1', { stage: 'applied' });
  assert.equal((await a('GET', '/applications')).data.all[0].appliedOn, '2026-12-30');
});
const app = (jobId: number, x: Partial<Application>): Application => ({
  jobId,
  title: 'Intern',
  company: `C${jobId}`,
  logo: null,
  hue: null,
  locations: [],
  deadline: null,
  closed: false,
  stage: 'applied',
  appliedOn: null,
  nextStep: '',
  nextOn: null,
  notes: '',
  seenCount: null,
  hasResume: false,
  hasLetter: false,
  interviewOn: null,
  replyBy: null,
  hasPost: false,
  timeline: [],
  savedAt: '2026-12-01',
  ...x,
});
test('sorting puts missing dates last, and closed ones at the bottom', () => {
  const all = [
      app(1, { appliedOn: '2026-12-01', stage: 'closed' }),
      app(2, { nextOn: '2027-01-03', stage: 'saved' }),
      app(3, { appliedOn: '2026-12-20', nextOn: '2027-01-01', stage: 'offer' }),
    ],
    ids = (s: Parameters<typeof sorted>[1]) => sorted(all, s).map((a) => a.jobId);
  assert.deepEqual(ids('applied'), [3, 1, 2]);
  assert.deepEqual(ids('next'), [3, 2, 1]);
  assert.deepEqual(ids('stage'), [3, 2, 1]);
  assert.deepEqual(ids('company'), [1, 2, 3]);
});
test('reminders: late steps, closing jobs and two quiet weeks, nothing else', () => {
  const r = reminders(
    [
      app(1, { nextStep: 'Interview', nextOn: '2026-12-29' }),
      app(2, { stage: 'saved', deadline: '2027-01-02' }),
      app(3, { appliedOn: '2026-12-10' }),
      app(4, { appliedOn: '2026-12-28' }),
      app(5, { stage: 'closed', nextOn: '2026-12-30' }),
      app(6, { stage: 'saved', deadline: '2026-12-01' }),
      app(7, { nextOn: '2027-03-01' }),
    ],
    '2026-12-30',
  );
  assert.deepEqual(
    r.map((x) => x.id),
    [1, 2, 3],
  );
  assert.match(r[0]!.text, /Interview for C1, yesterday/);
  assert.ok(r[0]!.late);
  assert.match(r[1]!.text, /closes in 3 days/);
});
test('the post I applied to is never replaced, and undo brings everything back', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1)]);
  await takeDetail(e.db, 1, 'Requirements\n\n- The first wording', e.now());
  const a = await e.person('ana'),
    kept = async () => JSON.stringify((await a('GET', '/applications/1/post')).data),
    one = async () => (await a('GET', '/applications')).data.all[0];
  await a('PUT', '/applications/1', { stage: 'applied', notes: 'Asked Priya about the team' });
  e.pass(3_600_000);
  await takeDetail(e.db, 1, 'Requirements\n\n- Another wording', e.now());

  for (const stage of ['saved', 'applied', 'closed', 'offer']) {
    await a('PUT', '/applications/1', { stage });
    assert.match(await kept(), /The first wording/, `after ${stage}`);
    e.pass(3_600_000);
  }
  const before = await one();

  await a('DELETE', '/applications/1');
  assert.equal(await one(), undefined);
  assert.equal((await a('GET', '/applications/1/post')).status, 404);
  assert.equal((await a('GET', '/jobs/1')).data.stage, null);
  await a('PUT', '/applications/1', { stage: 'offer' });
  assert.deepEqual(await one(), before, 'undo brings back the notes, the post and the timeline');
  assert.match(await kept(), /The first wording/);

  await a('DELETE', '/applications/1');
  e.pass(3_700_000);
  await a('GET', '/applications');
  assert.deepEqual(await e.db.q('SELECT 1 FROM applications'), [], 'after an hour it is really gone');
  assert.deepEqual(await e.db.q('SELECT 1 FROM kept_posts'), []);
});
