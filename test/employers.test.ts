import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../src/core/http.ts';
import type { HttpClient } from '../src/core/types.ts';
import type { LogoHttp } from '../src/logos/logos.ts';
import { isWellKnown } from '../server/competition.ts';
import { boardFrom, boardId, DIRECTORY } from '../server/employers.ts';
import { SOURCES } from '../server/worker.ts';
import { engine, listing } from './engine.ts';
import { network, reader, source } from './reading.ts';

const HOUR = 60 * 60_000;
const web = (json: (url: string) => unknown): HttpClient & LogoHttp => ({
  json: async <T>(url: string) => json(url) as T,
  text: async () => '',
  bytes: async () => {
    throw new Error('offline');
  },
});
const opening = (id: string, name: string, more = {}) => ({
  id,
  jobOpeningName: name,
  employmentStatusLabel: 'Full-Time',
  location: { city: 'Sydney', state: 'Nova Scotia' },
  atsLocation: { country: null, state: null, province: null, city: null },
  ...more,
});
const post = { result: { jobOpening: { jobOpeningName: 'x', description: '<p>Build robots.</p>' } } };

test('a job link says whose job page it came from, and nothing else does', () => {
  for (const [link, id] of [
    ['https://job-boards.greenhouse.io/brave/jobs/8412532', 'greenhouse:brave'],
    ['https://boards.greenhouse.io/embed/job_board?for=Orennia', 'greenhouse:orennia'],
    ['https://jobs.lever.co/kepler/0cfe3ce0', 'lever:kepler'],
    ['https://jobs.ashbyhq.com/Superhuman%20Platform%20Inc/51d2', 'ashby:Superhuman Platform Inc'],
    ['https://Marsdd.bamboohr.com/careers/465', 'bamboohr:marsdd'],
  ] as const)
    assert.equal(boardId(boardFrom(link)!), id);
  for (const link of [
    'not a link',
    'javascript:alert(1)',
    'https://jobs.lever.co/',
    'https://jobs.lever.co/%E0%A4%A',
    'https://www.bamboohr.com/careers/',
    'https://jobs.lever.co.evil.example/kepler/1',
    'https://evil.example/?jobs.lever.co/kepler',
    'https://a.b.bamboohr.com/careers/1',
    'http://169.254.169.254/latest',
  ])
    assert.equal(boardFrom(link), null, link);
});
test('the directory has no page twice, and every page is checked', () => {
  const ids = DIRECTORY.map(boardId),
    all = SOURCES.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(new Set(all).size, all.length);
  for (const id of ids) assert.ok(all.includes(id), id);
  for (const d of DIRECTORY) assert.ok(d.company!.trim().length > 1, d.board);
});
test('a small company’s page gives only its student jobs in Canada', async (t) => {
  const e = await reader(t, {
    http: web((url) =>
      url.endsWith('/careers/list')
        ? {
            result: [
              opening('1', 'Robotics Co-op'),
              opening('2', 'Welder'),
              opening('3', 'Machine Learning', { employmentStatusLabel: 'Intern' }),
              opening('4', 'Sales Intern', { location: { city: 'Austin', state: 'Texas' } }),
              opening('5', 'Lab Student', {
                location: null,
                atsLocation: { city: 'Guelph', province: 'Ontario', state: null, country: 'Canada' },
              }),
            ],
          }
        : post,
    ),
    sources: [SOURCES.find((s) => s.id === 'bamboohr:wasterobotics')!],
  });
  const { jobs } = (await e.browser()('GET', '/jobs')).data;
  assert.deepEqual(jobs.map((j: any) => j.title).sort(), ['Lab Student', 'Machine Learning', 'Robotics Co-op']);
  assert.ok(jobs.every((j: any) => j.company === 'Waste Robotics'));
});
test('a job that leaves a small page closes, even when it was the only student job there', async (t) => {
  let now = [opening('1', 'Robotics Co-op'), opening('2', 'Welder')];
  const e = await reader(t, {
    http: web((url) => (url.endsWith('/list') ? { result: now } : post)),
    sources: [SOURCES.find((s) => s.id === 'bamboohr:wasterobotics')!],
  });
  const total = async () => (await e.browser()('GET', '/jobs')).data.total;
  assert.equal(await total(), 1);
  now = [opening('2', 'Welder')];
  for (const left of [1, 0]) {
    e.pass(6 * HOUR + 1);
    await e.settle();
    assert.equal(await total(), left);
  }
});
test('an empty page closes nothing, because it may only be broken', async (t) => {
  let now = [opening('1', 'Robotics Co-op')];
  const e = await reader(t, {
    http: web((url) => (url.endsWith('/list') ? { result: now } : post)),
    sources: [SOURCES.find((s) => s.id === 'bamboohr:wasterobotics')!],
  });
  now = [];
  for (let i = 0; i < 3; i++) {
    e.pass(6 * HOUR + 1);
    await e.settle();
  }
  assert.equal((await e.browser()('GET', '/jobs')).data.total, 1);
});
test('a directory page that is gone is skipped quietly, and not asked again the same day', async (t) => {
  let asked = 0;
  const e = await reader(t, {
    http: web((url) => {
      asked++;
      throw new HttpError(404, url);
    }),
    sources: [SOURCES.find((s) => s.id === 'bamboohr:wasterobotics')!],
  });
  e.pass(24 * HOUR);
  await e.settle();
  assert.equal(asked, 1);
  assert.deepEqual((await e.browser()('GET', '/sources')).data, []);
});
test('one listed job leads to the employer’s other student jobs', async (t) => {
  const e = await reader(t, {
    http: web((url) =>
      url.includes('newplace.bamboohr.com/careers/list')
        ? { result: [opening('7', 'Listed Intern'), opening('8', 'Nobody Listed This Co-op')] }
        : post,
    ),
    sources: [
      source(() => [
        listing(1, { company: 'New Place', title: 'Listed Intern', url: 'https://newplace.bamboohr.com/careers/7' }),
      ]),
    ],
  });
  const { jobs } = (await e.browser()('GET', '/jobs')).data;
  assert.deepEqual(jobs.map((j: any) => j.title).sort(), ['Listed Intern', 'Nobody Listed This Co-op']);
  assert.ok(jobs.every((j: any) => j.company === 'New Place'));
});
test('a student can add a company, and everyone gets its jobs', async (t) => {
  const e = await reader(t, {
    http: web((url) => (url.endsWith('/careers/list') ? { result: [opening('1', 'Cheese Intern')] } : post)),
    sources: [],
  });
  const add = { url: 'tinydairy.bamboohr.com/careers', company: 'Tiny Dairy' };
  assert.equal((await e.browser()('POST', '/sources', add)).status, 401);
  const ana = await e.person('ana');
  assert.deepEqual((await ana('POST', '/sources', add)).data, { already: false });
  assert.deepEqual((await ana('POST', '/sources', add)).data, { already: true });
  for (const url of ['https://www.linkedin.com/company/x', 'http://127.0.0.1:4401/', 'hello'])
    assert.equal((await ana('POST', '/sources', { ...add, url })).status, 400, url);
  await e.settle();
  assert.deepEqual(
    (await e.browser()('GET', '/jobs')).data.jobs.map((j: any) => [j.title, j.company]),
    [['Cheese Intern', 'Tiny Dairy']],
  );
});
test('less known companies leaves out the big names, and its count matches the list', async (t) => {
  const e = await engine(t);
  await e.scan([
    listing(1, { company: 'Waste Robotics' }),
    listing(2, { company: 'Shopify' }),
    listing(3, { company: 'Microsoft Canada Inc.' }),
    listing(4, { company: 'Siemens Canada' }),
    listing(5, { company: 'Kawartha Dairy' }),
  ]);
  const a = e.browser(),
    got = (await a('GET', '/jobs?small=yes')).data;
  assert.deepEqual(
    got.jobs.map((j: any) => j.company).sort(),
    (await a('GET', '/jobs')).data.jobs
      .map((j: any) => j.company)
      .filter((c: string) => !isWellKnown(c))
      .sort(),
    'the database and the code agree on who is well known',
  );
  assert.ok(
    got.jobs.some((j: any) => j.company === 'Kawartha Dairy') && !got.jobs.some((j: any) => j.company === 'Shopify'),
  );
  for (const q of ['', '?small=yes'])
    assert.equal((await a('GET', `/counts${q}`)).data.small, got.total, 'the same with the filter on or off');
  assert.equal((await a('GET', '/jobs?small=maybe')).status, 400);
});

test('when a platform asks Workterm to slow down, it waits as long as it was told', async (t) => {
  const e = await engine(t);
  let asked = 0;
  const on = network(e, () => {
    asked++;
    return new Response('', { status: 429, headers: { 'retry-after': '7200' } });
  });
  const http = Object.assign(on.http, { bytes: async () => Promise.reject(new Error('offline')) });
  const r = await reader(t, { http, sources: [SOURCES.find((s) => s.id === 'bamboohr:wasterobotics')!] }, e);
  assert.equal(asked, 1);
  r.pass(HOUR);
  await r.settle();
  assert.equal(asked, 1, 'an hour is too early');
});
