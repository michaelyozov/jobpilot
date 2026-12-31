import test from 'node:test';
import assert from 'node:assert/strict';
import { takeDetail } from '../server/store.ts';
import { NOTHING_SAID, type Setup } from '../server/setup.ts';
import { engine, listing, type Send } from './engine.ts';
import { SAM, SAM_DRAFT, SAM_LETTER, SAM_TEXT } from './people.ts';

const MINE: Setup = {
  year: 2,
  graduates: '2029-04',
  coop: false,
  terms: ['Summer 2027'],
  months: [4],
  places: ['GTA', 'Remote'],
  status: 'permit',
  languages: ['English', 'Tagalog'],
  licence: null,
};
const COOP = 'Requirements\n\n- Must be enrolled in a formal co-op program\n- Python',
  DRIVE = "Requirements\n\n- A valid driver's licence is required\n- Python",
  PLAIN = 'Requirements\n\n- Python\n- SQL';
type Engine = Awaited<ReturnType<typeof engine>>;
/** Jobs with these posts, in order, so the first post belongs to job 1. */
const posts = async (e: Engine, list: string[]) => {
  await e.scan(list.map((_, i) => listing(i + 1)));
  for (const [i, text] of list.entries()) await takeDetail(e.db, i + 1, text, e.now());
};
const save = async (who: Send, setup: Setup) => {
  const r = await who('PUT', '/setup', setup);
  assert.equal(r.status, 200, JSON.stringify(r.data));
};
const ids = (r: { data: { jobs: { id: number }[] } }) => r.data.jobs.map((j) => j.id);
/** Every sentence in a saved post, in order. */
const words = (post: { text?: string; items?: string[] }[]) =>
  post.flatMap((b) => b.items ?? [b.text ?? '']).join('\n');

/* ---------- The answers themselves ---------- */
test('the setup starts empty, keeps what I say, and can be cleared', async (t) => {
  const a = await (await engine(t)).person('ana');

  assert.deepEqual((await a('GET', '/setup')).data, { setup: NOTHING_SAID });
  await save(a, MINE);
  assert.deepEqual((await a('GET', '/setup')).data, { setup: MINE });
  await save(a, NOTHING_SAID);
  assert.deepEqual((await a('GET', '/setup')).data, { setup: NOTHING_SAID });
});
test('a visitor has no setup to read or change', async (t) => {
  const visitor = (await engine(t)).browser();

  assert.equal((await visitor('GET', '/setup')).status, 401);
  assert.equal((await visitor('PUT', '/setup', MINE)).status, 401);
});
test('an answer that makes no sense is refused and changes nothing', async (t) => {
  const a = await (await engine(t)).person('ana');
  await save(a, MINE);

  for (const bad of [
    { year: 0 },
    { year: 2.5 },
    { graduates: '2029-13' },
    { graduates: 'April 2029' },
    { terms: ['May 2027'] },
    { months: [0] },
    { status: 'spy' },
    { coop: 'maybe' },
  ])
    assert.equal((await a('PUT', '/setup', { ...MINE, ...bad })).status, 400, JSON.stringify(bad));

  assert.deepEqual((await a('GET', '/setup')).data.setup, MINE);
});
test('nobody else can read my setup, even with a careless query', async (t) => {
  const e = await engine(t),
    a = await e.person('ana'),
    b = await e.person('bo');
  await save(a, MINE);

  assert.deepEqual((await b('GET', '/setup')).data, { setup: NOTHING_SAID });
  await save(b, { ...NOTHING_SAID, year: 4 });
  assert.deepEqual((await a('GET', '/setup')).data.setup, MINE, 'saving mine never touches yours');

  const [bo] = await e.db.q<{ id: string }>("SELECT id FROM users WHERE email = 'bo@example.com'"),
    tables = await e.db.q<{ t: string }>(
      "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public'",
    );
  let places = 0;
  for (const { t: table } of tables) {
    if (JSON.stringify(await e.db.q(`SELECT * FROM ${table}`)).includes('Tagalog')) places++;
    const seen = await e.db.as(bo!.id, (q) => q(`SELECT * FROM ${table}`)).catch(() => []);
    assert.ok(!JSON.stringify(seen).includes('Tagalog'), `${table} shows ana's answers to bo`);
  }
  assert.ok(places > 0, 'the answers are kept somewhere this test can see');
});
/** True when `inside` holds this setup anywhere. */
const holds = (inside: unknown, setup: Setup): boolean =>
  typeof inside === 'object' &&
  inside !== null &&
  (Object.entries(setup).every(
    ([k, v]) => JSON.stringify((inside as Record<string, unknown>)[k]) === JSON.stringify(v),
  ) ||
    Object.values(inside).some((x) => holds(x, setup)));
test('my download has my setup, and deleting my account deletes it', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await save(a, MINE);

  assert.ok(holds((await a('GET', '/account/data')).data, MINE), 'the download has every answer');

  await a('DELETE', '/account', { password: 'correct horse battery' });
  for (const { t: table } of await e.db.q<{ t: string }>(
    "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public'",
  ))
    assert.ok(!JSON.stringify(await e.db.q(`SELECT * FROM ${table}`)).includes('Tagalog'), table);
});

/* ---------- The answer on each job ---------- */
test('a job says whether I can take it, on its card and on its page, once it knows something about me', async (t) => {
  const e = await engine(t),
    a = await e.person('ana'),
    b = await e.person('bo');
  await posts(e, [COOP, DRIVE, PLAIN]);
  const cards = async (who: Send) =>
    Object.fromEntries((await who('GET', '/jobs')).data.jobs.map((j: any) => [j.id, j.verdict && j.verdict.answer]));

  assert.deepEqual(await cards(e.browser()), { 1: null, 2: null, 3: null }, 'a visitor');
  assert.equal((await e.browser()('GET', '/jobs/1')).data.verdict, null, 'a visitor on the page');
  assert.deepEqual(await cards(a), { 1: null, 2: null, 3: null }, 'nothing said yet');

  await save(a, MINE);
  assert.deepEqual(await cards(a), { 1: 'cannot', 2: 'check', 3: 'can' });
  const { verdict } = (await a('GET', '/jobs/1')).data;
  assert.equal(verdict.answer, 'cannot');
  assert.deepEqual(
    verdict.reasons.map((r: any) => [r.kind, r.answer, r.quote]),
    [['program', 'no', 'Must be enrolled in a formal co-op program']],
  );

  await b('PUT', '/profile', { profile: SAM, version: 0 });
  const alone = await cards(b);
  assert.deepEqual([alone[1], alone[2]], ['check', 'check'], 'a resume alone is enough to answer');
  assert.ok(alone[3] === 'can' || alone[3] === 'check', 'and nothing is ruled out without being said');

  await save(a, NOTHING_SAID);
  assert.deepEqual(await cards(a), { 1: null, 2: null, 3: null }, 'cleared again');
});
test('a reason always quotes the post, or the job list word for word when only it gave the term and the length', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await e.scan([listing(1, { terms: ['Fall 2027'], lengths: [16] })]);
  await takeDetail(e.db, 1, COOP, e.now());
  await save(a, MINE);

  const job = (await a('GET', '/jobs/1')).data,
    said = `${job.title}\n${words(job.post)}`;

  const from = (kind: string) => job.verdict.reasons.filter((r: any) => r.kind === kind);
  assert.deepEqual([from('dates').length, from('length').length, from('program').length], [1, 1, 1]);
  assert.equal(from('dates')[0].quote, job.facts.term.quote);
  assert.equal(from('length')[0].quote, job.facts.length.quote);
  assert.match(from('dates')[0].quote, /^Listed as Fall 2027/);
  for (const r of job.verdict.reasons)
    if (!r.quote.startsWith('Listed ')) assert.ok(said.includes(r.quote), `${r.quote} is not in the post`);
});
test('changing an answer, or the post, changes what a job says', async (t) => {
  const e = await engine(t),
    a = await e.person('ana'),
    answer = async () => (await a('GET', '/jobs/1')).data.verdict.answer;
  await posts(e, [COOP]);
  await save(a, MINE);
  assert.equal(await answer(), 'cannot');

  await save(a, { ...MINE, coop: true });
  assert.equal(await answer(), 'can');

  await save(a, MINE);
  await takeDetail(e.db, 1, PLAIN, e.now());
  assert.equal(await answer(), 'can');
});
test('"Only jobs I can take" leaves out what I can\'t, and never what is unknown', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await posts(e, [COOP, DRIVE, PLAIN]);
  await save(a, MINE);

  const r = await a('GET', '/jobs?take=yes');

  assert.deepEqual(ids(r).sort(), [2, 3]);
  assert.equal(r.data.total, 2, 'the count agrees with the list');
  assert.deepEqual(ids(await a('GET', '/jobs')).sort(), [1, 2, 3], 'without the filter, nothing is hidden');
  assert.equal((await a('GET', '/jobs?take=maybe')).status, 400);
});
test('"Only jobs I can take" hides nothing from someone it knows nothing about', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await posts(e, [COOP, DRIVE, PLAIN]);

  for (const who of [a, e.browser()]) assert.deepEqual(ids(await who('GET', '/jobs?take=yes')).sort(), [1, 2, 3]);
});
test('pages of "Only jobs I can take" never repeat or skip a job', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await posts(
    e,
    Array.from({ length: 31 }, (_, i) => (i % 3 ? PLAIN : COOP)), // jobs 1, 4, 7 ... 31 ask for co-op, which is 11 jobs
  );
  await save(a, MINE);

  const seen: number[] = [];
  for (let from = 0; from < 20; from += 6) {
    const r = await a('GET', `/jobs?take=yes&from=${from}&count=6`);
    assert.equal(r.data.total, 20);
    seen.push(...ids(r));
  }

  assert.deepEqual(
    seen.sort((x, y) => x - y),
    Array.from({ length: 31 }, (_, i) => i + 1).filter((id) => id % 3 !== 1),
  );
});

/* ---------- What must stay private ---------- */
test('my right to work never reaches the AI', async (t) => {
  const sent: unknown[] = [];
  for (const status of [null, 'citizen', 'permit', 'other'] as const) {
    const e = await engine(t),
      a = await e.person('ana'),
      form = new FormData();
    await posts(e, [`${COOP}\n- Must be a Canadian citizen\n\n${'We build tools for city buses. '.repeat(12)}`]);
    e.model.answers = { ...e.model.answers, resume: SAM_DRAFT, letter: SAM_LETTER };
    await save(a, { ...MINE, status });

    form.set('file', new File([SAM_TEXT], 'resume.txt'));
    await a('POST', '/profile/read', form);
    await e.desk.idle();
    await a('PUT', '/profile', { profile: SAM, version: 0 });
    for (const paper of ['resume', 'letter']) {
      assert.equal((await a('POST', `/jobs/1/${paper}`)).status, 202, paper);
      await e.desk.idle();
    }

    assert.ok(e.model.asked.length >= 3, 'the AI was asked to read, to write a resume and to write a letter');
    sent.push(JSON.stringify(e.model.asked));
  }
  for (const other of sent.slice(1)) assert.equal(other, sent[0], 'the same request, whatever my status is');
});
test('my right to work never changes the order of jobs', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  // Every mix of skills Sam has and doesn't have, with and without a rule about citizenship.
  const have = ['Python', 'Java', 'SQL'],
    lack = ['Rust', 'Kubernetes', 'Figma'],
    list: string[] = [];
  for (let h = 0; h <= 3; h++)
    for (let l = 0; l <= 2; l++)
      for (const rule of [[], ['Must be a Canadian citizen'], ['Must be a Canadian citizen or permanent resident']])
        list.push(
          `Requirements\n\n${[...rule, ...have.slice(0, h), ...lack.slice(0, l)].map((x) => `- ${x}`).join('\n')}`,
        );
  await posts(e, list);
  await a('PUT', '/profile', { profile: SAM, version: 0 });

  for (const sort of ['new', 'closing', 'match']) {
    const orders: number[][] = [];
    for (const status of [null, 'citizen', 'resident', 'permit', 'other'] as const) {
      await save(a, { ...MINE, status });
      orders.push(ids(await a('GET', `/jobs?sort=${sort}&count=100`)));
    }
    assert.equal(orders[0]!.length, 36, sort);
    for (const o of orders.slice(1)) assert.deepEqual(o, orders[0], sort);
  }
});

/* ---------- The post, kept ---------- */
const FIRST = 'About us\n\nWe build maps for hikers.\n\nPay is $28 per hour.\n\nRequirements\n\n- Python',
  SECOND = 'About us\n\nWe build maps for sailors.\n\nPay is $31 per hour.\n\nRequirements\n\n- Rust';
test('the post is kept when I apply, and stays the same after it changes and closes', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await e.scan([listing(1), listing(2), listing(3)]);
  await takeDetail(e.db, 1, FIRST, e.now());

  await a('PUT', '/applications/1', { stage: 'saved' });
  assert.equal((await a('GET', '/applications/1/post')).status, 404, 'saving a job is not applying');
  const when = e.now().toISOString();
  await a('PUT', '/applications/1', { stage: 'applied' });
  const kept = await a('GET', '/applications/1/post');
  assert.equal(kept.status, 200);
  assert.deepEqual([kept.data.title, kept.data.company], ['Developer Intern 1', 'Company 1']);
  assert.equal(new Date(kept.data.keptAt).toISOString(), when);
  for (const part of ['We build maps for hikers.', 'Pay is $28 per hour.', 'Python'])
    assert.ok(words(kept.data.post).includes(part), part);

  e.pass(86_400_000);
  await e.scan([listing(1, { title: 'Senior Map Developer' }), listing(2), listing(3)]);
  await takeDetail(e.db, 1, SECOND, e.now());
  await a('PUT', '/applications/1', { stage: 'interview' });
  await a('PUT', '/applications/1', { notes: 'They called' });
  assert.deepEqual((await a('GET', '/applications/1/post')).data, kept.data, 'after the post changed');

  await e.scan([listing(2), listing(3)]);
  await e.scan([listing(2), listing(3)]);
  assert.equal((await a('GET', '/jobs/1')).data.closed, true);
  assert.deepEqual((await a('GET', '/applications/1/post')).data, kept.data, 'after the job closed');
});
test('the post is kept too when I first add a job at a later stage', async (t) => {
  for (const stage of ['applied', 'test', 'interview', 'offer']) {
    const e = await engine(t),
      a = await e.person('ana');
    await posts(e, [FIRST]);

    await a('PUT', '/applications/1', { stage });

    assert.match(words((await a('GET', '/applications/1/post')).data.post), /maps for hikers/, stage);
  }
});
test('a kept post is only for the person who applied', async (t) => {
  const e = await engine(t),
    a = await e.person('ana'),
    b = await e.person('bo');
  await posts(e, [FIRST]);
  await a('PUT', '/applications/1', { stage: 'applied' });
  await b('PUT', '/applications/1', { stage: 'saved' });

  assert.equal((await b('GET', '/applications/1/post')).status, 404);
  assert.equal((await e.browser()('GET', '/applications/1/post')).status, 401);
  assert.equal((await a('GET', '/applications/99/post')).status, 404);
});

/* ---------- What changed, and when ---------- */
interface Version {
  title: string;
  description: string;
  at: Date | string;
}
const versions = (e: Engine) =>
  e.db.q<Version>('SELECT title, description, at FROM versions WHERE job_id = 1 ORDER BY at, title, description');
test('when a post is reworded, the old wording is kept and the change is listed', async (t) => {
  const e = await engine(t),
    get = e.browser();
  await posts(e, [FIRST]);
  assert.deepEqual(await versions(e), [], 'reading a post for the first time is not a change');
  await takeDetail(e.db, 1, FIRST, e.now());
  assert.deepEqual(await versions(e), [], 'reading the same words again is not a change');
  const before = (await get('GET', '/jobs/1')).data.changes.length;

  e.pass(3_600_000);
  await takeDetail(e.db, 1, SECOND, e.now());
  e.pass(3_600_000);
  await takeDetail(e.db, 1, PLAIN, e.now());

  assert.deepEqual(
    (await versions(e)).map((v) => [v.title, v.description]),
    [
      ['Developer Intern 1', FIRST],
      ['Developer Intern 1', SECOND],
    ],
  );
  assert.ok((await get('GET', '/jobs/1')).data.changes.length >= before + 2, 'both changes are listed');
});
test('a post that changes only a few words is still a change', async (t) => {
  const e = await engine(t),
    get = e.browser();
  await posts(e, [FIRST]);
  const before = (await get('GET', '/jobs/1')).data.changes.length;

  e.pass(3_600_000);
  await takeDetail(e.db, 1, FIRST.replace('hikers', 'cyclists'), e.now());

  assert.deepEqual(
    (await versions(e)).map((v) => v.description),
    [FIRST],
  );
  const { changes } = (await get('GET', '/jobs/1')).data;
  assert.equal(changes.length, before + 1);
  assert.equal(new Date(changes[0].at).toISOString(), e.now().toISOString(), 'newest first, with its time');
});
test('a new title is a change, with the old and the new one', async (t) => {
  const e = await engine(t);
  await posts(e, [FIRST]);

  await e.scan([listing(1, { title: 'Map Developer Intern' })]);

  const job = (await e.browser()('GET', '/jobs/1')).data;
  assert.equal(job.title, 'Map Developer Intern');
  assert.ok(
    job.changes.some((c: any) => c.was === 'Developer Intern 1' && c.now === 'Map Developer Intern'),
    JSON.stringify(job.changes),
  );
  assert.deepEqual(
    (await versions(e)).map((v) => [v.title, v.description]),
    [['Developer Intern 1', FIRST]],
  );
});
test('new pay is a change, with the old and the new one', async (t) => {
  const e = await engine(t);
  await posts(e, [FIRST]);

  e.pass(3_600_000);
  await takeDetail(e.db, 1, SECOND, e.now());

  const { changes } = (await e.browser()('GET', '/jobs/1')).data;
  assert.ok(
    changes.some((c: any) => c.was === '$28 an hour' && c.now === '$31 an hour'),
    JSON.stringify(changes),
  );
});
test('a job listed outside my places says so, and one with an unclear place is never ruled out', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  await e.scan([
    listing(1, { locations: ['Edmonton, AB, Canada'] }),
    listing(2, { locations: ['Canada'] }),
    listing(3, { locations: ['Edmonton, AB, Canada', 'Toronto, ON, Canada'] }),
  ]);
  for (const id of [1, 2, 3]) await takeDetail(e.db, id, PLAIN, e.now());
  await save(a, { ...NOTHING_SAID, places: ['Ontario'] });
  const one = (await a('GET', '/jobs/1')).data.verdict;
  assert.equal(one.answer, 'cannot');
  assert.match(one.reasons[0].quote, /^Listed in .*Edmonton/);
  for (const id of [2, 3]) assert.notEqual((await a('GET', `/jobs/${id}`)).data.verdict.answer, 'cannot', String(id));
});
