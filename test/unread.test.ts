import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, HumanOnly, RetryLater } from '../src/core/http.ts';
import { NOTHING_SAID, type Setup } from '../server/setup.ts';
import { takeDetail } from '../server/store.ts';
import { engine, listing, type Send } from './engine.ts';
import { SAM } from './people.ts';
import { page, reader, source } from './reading.ts';

const MIN = 60_000,
  DAY = 24 * 60 * MIN;
/** Someone who answered everything, so nothing but the post itself can be missing. */
const ME: Setup = {
  year: 2,
  graduates: '2029-04',
  coop: true,
  terms: ['Summer 2027'],
  months: [4],
  places: ['GTA', 'Remote'],
  status: 'citizen',
  languages: ['English'],
  licence: true,
};
const url = (n: number) => `https://jobs${n}.example.com/${n}`;
/** One job per page, in order, each on its own site, read by the real worker. A page is its words, or what goes wrong when it is opened. */
async function pages(t: test.TestContext, list: (string | Error)[]) {
  const now: (string | Error)[] = [...list];
  const open = (asked: string): string => {
    const p = now[list.findIndex((_, i) => asked === url(i + 1))];
    if (p === undefined) throw new Error('offline');
    if (p instanceof Error) throw p;
    return p;
  };
  const http = {
    text: async (asked: string) => open(asked),
    json: async () => {
      throw new Error('unused');
    },
    bytes: async () => {
      throw new Error('offline');
    },
  };
  const e = await reader(t, {
    http,
    sources: [source(() => list.map((_, i) => listing(i + 1, { url: url(i + 1) })))],
  });
  const me = await e.person('ana');
  assert.equal((await me('PUT', '/setup', ME)).status, 200);
  return { ...e, me, change: (n: number, p: string | Error) => (now[n - 1] = p) };
}
/** What a person is told about a job, on its card and on its page. The two must agree. */
async function told(who: Send, id: number): Promise<string | null> {
  const card = (await who('GET', '/jobs?count=60')).data.jobs.find((j: { id: number }) => j.id === id),
    { verdict } = (await who('GET', `/jobs/${id}`)).data;
  assert.deepEqual(card.verdict, verdict, 'the card and the page say the same');
  return verdict?.answer ?? null;
}

// Two things a second year computer science student has, so the answer can be a real "You can apply".
const ASKS = `${'We build useful tools for people. '.repeat(5)}</p><h3>Requirements</h3><ul><li>Currently enrolled in a computer science degree</li><li>Python</li></ul><p>`;
test('a post that was read says "You can apply" only when it has requirements to read', async (t) => {
  const { me, job } = await pages(t, [page(ASKS), page()]);

  assert.equal((await job(1)).detail, 'read');
  assert.equal(await told(me, 1), 'can');
  assert.equal((await job(2)).detail, 'read');
  assert.equal(await told(me, 2), 'check', 'nothing was found that says who they want');
});
test('a post nobody could read never says "You can apply"', async (t) => {
  const { me, job, pass, settle } = await pages(t, [
    new HumanOnly('This site only lets people read its job pages, not apps'),
    new HttpError(403, url(2)),
    new RetryLater('jobs.example.com', Date.UTC(2027, 5, 1)),
    '<html><body>Please turn on JavaScript</body></html>',
    new HttpError(500, url(5)),
  ]);
  // A page that fails is tried three times before it counts as failed.
  for (let i = 0; i < 3; i++) {
    pass(31 * MIN);
    await settle();
  }

  const states = [];
  for (const id of [1, 2, 3, 4, 5]) states.push((await job(id)).detail);
  assert.deepEqual(states, ['blocked', 'blocked', 'waiting', 'failed', 'failed']);
  for (const id of [1, 2, 3, 4, 5]) assert.equal(await told(me, id), 'check', `job ${id}, ${states[id - 1]}`);
});
test('a post nobody could read never says yes to someone with only a resume either', async (t) => {
  const { person } = await pages(t, [new HumanOnly('no')]),
    sam = await person('sam');
  assert.equal((await sam('PUT', '/profile', { profile: SAM, version: 0 })).status, 200);

  assert.equal(await told(sam, 1), 'check');
});
test('an unread job is kept under "Only jobs I can take", because nothing rules it out', async (t) => {
  const { me } = await pages(t, [new HumanOnly('no'), page()]);

  const { jobs } = (await me('GET', '/jobs?take=yes')).data;
  assert.deepEqual(jobs.map((j: { id: number }) => j.id).sort(), [1, 2]);
});
test('an unread job can still be ruled out by its place', async (t) => {
  const { me } = await pages(t, [new HumanOnly('no')]);
  await me('PUT', '/setup', { ...NOTHING_SAID, places: ['Alberta'] });

  assert.equal(await told(me, 1), 'cannot');
});
test('once the page can be read, the answer changes, and a later failure does not lose the post', async (t) => {
  const { me, job, change, pass, settle } = await pages(t, [new HumanOnly('no')]);
  assert.equal(await told(me, 1), 'check');

  change(1, page(ASKS));
  pass(31 * DAY);
  await settle();
  assert.deepEqual([(await job(1)).detail, await told(me, 1)], ['read', 'can']);

  change(1, new HumanOnly('no'));
  pass(8 * DAY);
  await settle();
  const after = await job(1);
  assert.equal(after.detail, 'read');
  assert.ok(JSON.stringify(after.post).includes('We build useful tools'));
});
/** A Greenhouse and a Lever job whose posts have a title and nothing else. */
const EMPTY = {
  urls: ['https://boards.greenhouse.io/acme/jobs/1', 'https://jobs.lever.co/acme/2'],
  http: {
    text: async () => '',
    json: async <T>(asked: string) =>
      (asked.includes('greenhouse')
        ? { title: 'Developer Intern', content: '&lt;p&gt; &lt;/p&gt;' }
        : { text: 'Developer Intern', hostedUrl: asked }) as T,
    bytes: async () => {
      throw new Error('offline');
    },
  },
};
test('a post that comes back with no words in it was not read', async (t) => {
  const { urls, http } = EMPTY,
    e = await reader(t, { http, sources: [source(() => urls.map((u, i) => listing(i + 1, { url: u })))] }),
    me = await e.person('ana');
  await me('PUT', '/setup', ME);

  for (const id of [1, 2]) {
    assert.notEqual((await e.job(id)).detail, 'read');
    assert.equal(await told(me, id), 'check');
  }
});
test('an employer feed with an empty post does not count as read, and never wipes one that was', async (t) => {
  let words = ' \n ';
  const e = await reader(t, {
      http: EMPTY.http,
      sources: [source(() => [listing(1, { url: EMPTY.urls[1]!, description: words })])],
    }),
    me = await e.person('ana');
  await me('PUT', '/setup', ME);
  assert.notEqual((await e.job(1)).detail, 'read');
  assert.equal(await told(me, 1), 'check');

  await takeDetail(e.db, 1, 'We build useful tools for people.', e.now());
  words = '';
  e.pass(61 * MIN);
  await e.settle();
  assert.ok(JSON.stringify((await e.job(1)).post).includes('We build useful tools'));
});
test('a post that was saved as read with no words in it, before this was fixed, is looked at again', async (t) => {
  const e = await engine(t),
    me = await e.person('ana');
  await me('PUT', '/setup', ME);
  await e.scan([listing(1, { url: EMPTY.urls[0]! })]);
  await e.db.q("UPDATE jobs SET detail = 'read'");
  const detail = async () => (await me('GET', '/jobs/1')).data.detail;
  assert.equal(await detail(), 'read', 'what it used to say');

  await reader(t, { http: EMPTY.http, sources: [] }, e);

  assert.notEqual(await detail(), 'read', 'an empty post is not one that was read');
  assert.equal(await told(me, 1), 'check');
});
