import test from 'node:test';
import assert from 'node:assert/strict';
import { closePast, takeDetail } from '../server/store.ts';
import { HttpError, RetryLater } from '../src/core/http.ts';
import { Worker } from '../server/worker.ts';
import { engine, listing, LIST } from './engine.ts';

const ids = (r: { data: { jobs: { id: number }[] } }) => r.data.jobs.map((j) => j.id);
test('a job closes only after two complete checks without it, and opens again if it comes back', async (t) => {
  const { scan, browser, db } = await engine(t),
    get = browser(),
    all = [1, 2, 3].map((n) => listing(n));
  await scan(all);
  assert.equal((await get('GET', '/jobs')).data.total, 3);
  assert.equal((await scan(all.slice(1))).closed, 0);
  assert.equal((await get('GET', '/jobs')).data.total, 3, 'one miss is not enough');
  assert.equal((await scan(all.slice(1))).closed, 1);
  assert.equal((await get('GET', '/jobs')).data.total, 2);
  const one = (await get('GET', '/jobs/1')).data;
  assert.equal(one.closed, true);
  assert.equal(one.changes[0].what, 'Closed');
  await scan(all);
  assert.equal((await get('GET', '/jobs')).data.total, 3);
  assert.equal((await db.q('SELECT 1 FROM jobs')).length, 3, 'still one row each');
});
test('a list that suddenly halves closes nothing', async (t) => {
  const { scan } = await engine(t),
    all = Array.from({ length: 20 }, (_, i) => listing(i + 1));
  await scan(all);
  for (let i = 0; i < 3; i++) {
    const r = await scan(all.slice(0, 4));
    assert.equal(r.closed, 0);
    assert.match(r.problem!, /much shorter/);
  }
});
test('a job on two lists stays open until both lose it', async (t) => {
  const { scan } = await engine(t),
    a = listing(1),
    other = { id: 'lever:x', name: 'X' };
  const rest = listing(2),
    theirs = listing(3, { source: other.id });
  await scan([a, rest]);
  await scan([{ ...a, source: other.id }, theirs], other);
  await scan([rest]);
  assert.equal((await scan([rest])).closed, 0);
  await scan([theirs], other);
  assert.equal((await scan([theirs], other)).closed, 1);
});
test('the same posting through two links is one job', async (t) => {
  const { scan, db } = await engine(t),
    id = '480d9d41-33d0-429a-8883-7f9ec305a30f';
  await scan([
    listing(1, { url: `https://jobs.lever.co/waabi/${id}` }),
    listing(2, { url: `https://jobs.lever.co/waabi/${id}/apply?ref=x` }),
  ]);
  assert.equal((await db.q('SELECT 1 FROM jobs')).length, 1);
});
test('a passed deadline closes a job a day later, and a change of deadline is written down', async (t) => {
  const { scan, db, browser, now } = await engine(t);
  await scan([listing(1)]);
  await takeDetail(db, 1, 'We need help.\nApplication deadline: January 5, 2027', now());
  await takeDetail(db, 1, 'We need help.\nApplication deadline: January 9, 2027', now());
  const j = (await browser()('GET', '/jobs/1')).data;
  assert.equal(j.deadline, '2027-01-09');
  assert.deepEqual([j.changes[0].was, j.changes[0].now], ['2027-01-05', '2027-01-09']);
  await closePast(db, new Date('2027-01-10T12:00:00Z'));
  assert.equal((await browser()('GET', '/jobs/1')).data.closed, false);
  await closePast(db, new Date('2027-01-11T12:00:00Z'));
  assert.equal((await browser()('GET', '/jobs/1')).data.closed, true);
});
test('search reads titles, companies, places and the whole post', async (t) => {
  const { scan, db, browser, now } = await engine(t),
    get = browser();
  await scan([
    listing(1, { company: 'Maple Robotics' }),
    listing(2, { title: 'Accounting Student', locations: ['Calgary, AB'] }),
    listing(3),
  ]);
  await takeDetail(db, 1, 'Requirements\n• C++ and Linux', now());
  await takeDetail(db, 2, 'Requirements\n• Excel and care', now());
  await takeDetail(db, 3, 'Requirements\n• Golang\n• PostgreSQL', now());
  const find = async (q: string) => ids(await get('GET', `/jobs?q=${encodeURIComponent(q)}`)).sort();
  assert.deepEqual(await find('maple'), [1]);
  assert.deepEqual(await find('calg'), [2]);
  assert.deepEqual(await find('C++'), [1]);
  assert.deepEqual(await find('go'), [3]);
  assert.deepEqual(await find('postgres'), [3]);
  assert.deepEqual(await find('excel accounting'), [2]);
  assert.deepEqual(await find('nothing here'), []);
  assert.deepEqual(await find("'; DROP TABLE jobs; --"), []);
  assert.deepEqual(await find('!!!'), []);
  assert.equal((await find('developer')).length, 2);
});
test('filters keep jobs that do not say, mark them, and put them last', async (t) => {
  const { scan, browser } = await engine(t),
    get = browser();
  await scan([
    listing(1, { lengths: [] }),
    listing(2, { title: 'Developer, 4 month co-op' }),
    listing(3, { lengths: [16] }),
    listing(4, { locations: ['Vancouver, BC'], lengths: [3] }),
    listing(5, { locations: [], lengths: [4] }),
  ]);
  const four = await get('GET', '/jobs?months=4');
  assert.deepEqual(ids(four).slice().sort(), [1, 2, 4, 5]);
  assert.equal(ids(four).at(-1), 1);
  assert.deepEqual(four.data.jobs.at(-1).unsure, ['length']);
  const gta = await get('GET', '/jobs?place=GTA');
  assert.deepEqual(ids(gta).slice().sort(), [1, 2, 3, 5]);
  assert.equal(ids(gta).at(-1), 5);
  assert.deepEqual(gta.data.jobs.at(-1).unsure, ['place']);
  assert.equal((await get('GET', '/jobs?months=abc')).status, 400);
});
test('pages of results never repeat or skip a job', async (t) => {
  const { scan, browser } = await engine(t),
    get = browser();
  await scan(Array.from({ length: 57 }, (_, i) => listing(i + 1)));
  const seen: number[] = [];
  for (let from = 0; from < 57; from += 20) seen.push(...ids(await get('GET', `/jobs?from=${from}&count=20`)));
  assert.equal(new Set(seen).size, 57);
  assert.equal(seen.length, 57);
});
test('each fact on the page carries its sentence, and the rest says nothing', async (t) => {
  const { scan, db, browser, now } = await engine(t);
  await scan([listing(1, { terms: [] })]);
  await takeDetail(db, 1, 'About\n\nPay is $30 per hour.', now());
  const j = (await browser()('GET', '/jobs/1')).data;
  assert.deepEqual(j.facts.pay, { value: '$30 an hour', quote: 'Pay is $30 per hour.' });
  assert.equal(j.facts.term, null);
  assert.equal(j.facts.deadline, null);
  assert.equal(j.checkedAt !== null, true);
  assert.deepEqual(j.sources, [{ name: 'coawp.com', credit: 'https://coawp.com' }]);
});
test('the worker reads lists and pages, waits when told to, and survives a bad source', async (t) => {
  const { db, logos, now, pass, browser } = await engine(t);
  let slow = true,
    gone = false;
  const asked: string[] = [];
  const http = {
    text: async (url: string) => {
      asked.push(url);
      if (gone) throw new HttpError(410, url);
      if (slow && url.endsWith('/2')) {
        slow = false;
        throw new RetryLater('x', now().getTime() + 60_000);
      }
      return `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', description: `<p>${'We build useful tools for people. '.repeat(4)}</p><h3>Requirements</h3><ul><li>Python</li></ul>` })}</script>`;
    },
    json: async () => {
      throw new Error('unused');
    },
    bytes: async () => {
      throw new Error('offline');
    },
  };
  const sources = [
    { id: 'coawp', name: 'coawp.com', lane: 'a', list: async () => [listing(1), listing(2)] },
    {
      id: 'bad',
      name: 'Bad',
      lane: 'b',
      list: async () => {
        throw new Error('The list changed format');
      },
    },
  ];
  const w = new Worker({
    db,
    logos,
    http: http as never,
    sources,
    now,
    painter: async () => ({ paint: async () => null, close: async () => {} }),
  });
  await w.start();
  await w.drain();
  const get = browser();
  assert.equal((await get('GET', '/jobs/1')).data.detail, 'read');
  assert.equal((await get('GET', '/jobs/2')).data.detail, 'waiting');
  assert.equal((await get('GET', '/sources')).data.find((s: { name: string }) => s.name === 'Bad').problem, true);
  pass(61_000);
  await w.drain();
  assert.equal((await get('GET', '/jobs/2')).data.detail, 'read');
  assert.equal(asked.filter((u) => u.endsWith('/1')).length, 1, 'a page is read once');
  gone = true;
  pass(8 * 86_400_000);
  await w.drain();
  assert.equal((await get('GET', '/jobs/1')).data.closed, false, 'one missing page is not enough');
  pass(3_700_000);
  await w.drain();
  assert.equal((await get('GET', '/jobs/1')).data.closed, true);
  await w.stop();
});
