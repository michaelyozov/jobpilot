import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PoliteHttp, RetryLater, HttpError, HumanOnly, isPrivateAddress, providerFor } from '../src/core/http.ts';
import { hasWord, jobKey, locationMatches, matchListing } from '../src/core/matching.ts';
import { Store } from '../src/core/db.ts';
import { Worker, Permanent } from '../src/core/worker.ts';
import { scan, describeHandler } from '../src/core/discovery.ts';
import { kindFromTitle } from '../src/sources/listings/boards.ts';
import { workdayApiUrl } from '../src/sources/details/workday.ts';
import { greenhouseRef } from '../src/sources/details/greenhouse.ts';
import { parseJobPosting, parseMicrodata } from '../src/sources/details/jsonld.ts';
import { detailAdapterFor } from '../src/sources/index.ts';
import { htmlToText } from '../src/core/text.ts';
import type { HttpClient, Listing, SearchConfig } from '../src/core/types.ts';

const config: SearchConfig = { kinds: ['internship'], terms: ['Summer 2027'], places: ['Toronto', 'Markham'], remoteCountry: 'Canada', lengths: [], categories: [],
  degrees: ["Bachelor's"], titleKeywords: [], excludeCompanies: ['BadCo'], excludeTitleWords: ['PhD'], boards: [] };
const listing = (o: Partial<Listing> = {}): Listing => ({ source: 't', company: 'Acme', title: 'Software Intern', url: 'https://jobs.lever.co/acme/1', locations: ['Toronto, ON, Canada'],
  kind: 'internship', terms: ['Summer 2027'], degrees: [], category: 'Software', postedAt: 1, ...o });

function client(responses: (Response | ((u: string) => Response))[]) {
  let t = 0; const calls: { url: string; at: number }[] = [];
  const http = new PoliteHttp({ now: () => t, sleep: async (ms) => { t += ms; }, random: () => 0, checkAddress: async () => {},
    fetch: (async (u: URL) => { calls.push({ url: String(u), at: t }); const r = responses.shift()!; return typeof r === 'function' ? r(String(u)) : r; }) as unknown as typeof fetch });
  return { http, calls, advance: (ms: number) => { t += ms; } };
}

test('matching rules', () => {
  assert.equal(matchListing(listing(), config).ok, true);
  for (const bad of [{ company: 'badco' }, { title: 'PhD Research Intern' }, { terms: ['Fall 2026'] }, { degrees: ['PhD'] }, { locations: ['Montreal, QC, Canada'] }, { kind: 'full_time' as const }])
    assert.equal(matchListing(listing(bad), config).ok, false, JSON.stringify(bad));
  assert.equal(matchListing(listing({ terms: [], locations: [] }), config).ok, true, 'unknown data passes');
  assert.equal(hasWord('Internal Tools', 'intern'), false);
  assert.equal(hasWord('Montréal, QC', 'Montreal'), true);
  assert.equal(locationMatches('Remote in Canada', config), true);
  assert.equal(locationMatches('Remote in USA', config), false);
});

test('one posting has one key across link variants', () => {
  assert.equal(jobKey('https://jobs.lever.co/a/1/apply?utm_source=x'), jobKey('https://jobs.lever.co/a/1'));
  assert.equal(jobKey('https://x.wd3.myworkdayjobs.com/en-US/Site/job/T/R_1'), jobKey('https://x.wd3.myworkdayjobs.com/Site/job/T/R_1'));
  assert.notEqual(jobKey('https://stripe.com/jobs/search?gh_jid=1'), jobKey('https://stripe.com/jobs/search?gh_jid=2'));
});

test('employers on one platform share a request limit', async () => {
  const { http, calls } = client([new Response('a'), new Response('b')]);
  assert.equal(providerFor('https://rbc.wd3.myworkdayjobs.com/x'), 'workday');
  await Promise.all([http.text('https://rbc.wd3.myworkdayjobs.com/1'), http.text('https://bmo.wd3.myworkdayjobs.com/2')]);
  assert.equal(calls[1]!.at - calls[0]!.at, 10_000);
});

test('429 stops requests until Retry-After, and repeat 429s back off further', async () => {
  const { http, calls, advance } = client([new Response('', { status: 429, headers: { 'retry-after': '120' } }), new Response('', { status: 429 }), new Response('ok')]);
  const u = 'https://a.wd1.myworkdayjobs.com/1';
  await assert.rejects(http.text(u), (e: RetryLater) => e.until === 120_000);
  await assert.rejects(http.text(u), RetryLater);
  assert.equal(calls.length, 1, 'no request during cooldown');
  advance(120_000);
  await assert.rejects(http.text(u), (e: RetryLater) => e.until === 240_000);
  advance(120_000);
  assert.equal(await http.text(u), 'ok');
});

test('a human check stops all requests to that platform', async () => {
  const { http, calls } = client([new Response('', { status: 429, headers: { 'cf-mitigated': 'challenge' } })]);
  const s = new Store(':memory:'), w = new Worker(s, { describe: describeHandler(s, http) });
  for (const n of [1, 2, 3]) s.enqueue('describe', 'web:workday', s.upsertJob(listing({ url: `https://a.wd1.myworkdayjobs.com/S/job/T/${n}` })).id);
  while (w.pump()) await w.idle();
  assert.equal(calls.length, 1);
  assert.deepEqual(s.jobs().map((j) => j.status), Array(3).fill('needs_description'));
  assert.ok(new HumanOnly('x') instanceof Error);
});

test('the pace slows after a 429', async () => {
  const { http, calls, advance } = client([new Response('', { status: 429 }), new Response('a'), new Response('b')]);
  const u = 'https://a.wd1.myworkdayjobs.com/';
  await assert.rejects(http.text(`${u}1`), RetryLater); advance(60_000);
  await http.text(`${u}1`); await http.text(`${u}2`);
  assert.ok(calls[2]!.at - calls[1]!.at > 14_000);
});

test('private addresses are refused, including through a redirect', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.equal(isPrivateAddress(ip), true, ip);
  assert.equal(isPrivateAddress('1.1.1.1'), false);
  await assert.rejects(new PoliteHttp().text('https://127.0.0.1/'), /private address/);
  await assert.rejects(new PoliteHttp().text('https://[::1]/'), /private address/);
  await assert.rejects(new PoliteHttp().text('http://example.com/'), /non-HTTPS/);
  const checked: string[] = [];
  const http = new PoliteHttp({ checkAddress: async (u) => { checked.push(u.hostname); if (u.hostname === '127.0.0.1') throw new Error('private'); },
    fetch: (async () => new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/' } })) as unknown as typeof fetch });
  await assert.rejects(http.text('https://ok.example/'), /private/);
  assert.deepEqual(checked, ['ok.example', '127.0.0.1']);
});

test('adapter URL parsing', () => {
  assert.equal(workdayApiUrl(new URL('https://sunlife.wd3.myworkdayjobs.com/en-US/Campus/job/Waterloo/Role_1/apply/x')), 'https://sunlife.wd3.myworkdayjobs.com/wday/cxs/sunlife/Campus/job/Waterloo/Role_1');
  assert.deepEqual(greenhouseRef(new URL('https://app.careerpuck.com/job-board/lyft/job/88?gh_jid=88')), { board: 'lyft', id: '88' });
  assert.deepEqual(greenhouseRef(new URL('https://stripe.com/jobs/search?gh_jid=5')), { board: 'stripe', id: '5' });
  assert.equal(detailAdapterFor(new URL('https://careers.ibm.com/x')).id, 'jsonld');
});

test('reads schema.org job data and strips markup', () => {
  const d = parseJobPosting(`<script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Dev","description":"<p>${'Build things. '.repeat(10)}</p><script>x</script"}]}</script>`);
  assert.equal(d?.title, 'Dev');
  const micro = parseMicrodata(`<div itemscope itemtype="http://schema.org/JobPosting"><span itemprop="description"><span class="x"><p>${'Build things. '.repeat(10)}</p></span><p>End</p></span><p>Footer</p></div>`);
  assert.match(micro!.description, /End$/);
  assert.equal(htmlToText('<a>Title</a><p>Company</p>'), 'Title\nCompany');
  assert.equal(htmlToText('<ul><li>A &amp; B</li></ul><script>evil()</script>'), '• A & B');
});

test('scanning twice adds nothing and keeps progress', async () => {
  const s = new Store(':memory:');
  const src = { id: 'fake', async *list() { yield listing(); yield listing({ url: 'https://jobs.lever.co/acme/1/apply' }); yield listing({ url: 'https://jobs.lever.co/acme/2', locations: ['Paris'] }); } };
  assert.deepEqual(await scan(s, {} as HttpClient, [src], config), { seen: 3, matched: 2, added: 1, errors: [] });
  s.setStatus(1, 'applied');
  assert.equal((await scan(s, {} as HttpClient, [src], config)).added, 0);
  assert.equal(s.job(1)!.status, 'applied');
});

test('worker: rate limits postpone the lane without using attempts, failures stop after three', async () => {
  let t = 0; const s = new Store(':memory:', () => t);
  s.enqueue('a', 'web:x', null); s.enqueue('b', 'web:x', null); s.enqueue('c', 'web:y', null); s.enqueue('d', 'web:z', null);
  let limited = true; const ran: string[] = [], failed: string[] = [];
  const w = new Worker(s, { a: async () => { if (limited) throw new RetryLater('x', 999.4); ran.push('a'); }, b: async () => { ran.push('b'); },
    c: async () => { throw new Error('flaky'); }, d: async () => { throw new Permanent('no'); } }, (k) => failed.push(k.kind));
  assert.equal(w.pump(), 3); await w.idle();
  assert.equal(w.pump(), 0, 'b waits with its lane');
  limited = false; t = 1000; w.pump(); await w.idle(); w.pump(); await w.idle();
  assert.deepEqual(ran.sort(), ['a', 'b']);
  for (let i = 0; i < 4; i++) { t += 1e6; w.pump(); await w.idle(); }
  assert.deepEqual(failed, ['d', 'c']);
});

test('a crash returns running work to the queue', () => {
  const s = new Store(':memory:'); s.enqueue('a', 'l', null);
  assert.ok(s.claim([])); assert.equal(s.claim([]), undefined);
  s.recover(); assert.ok(s.claim([]));
});

test('missing postings close; unreadable ones ask for a description', async () => {
  const s = new Store(':memory:');
  const a = s.upsertJob(listing()).id, b = s.upsertJob(listing({ url: 'https://careers.example/1' })).id;
  const http = { json: async () => { throw new HttpError(404, 'https://x.com'); }, text: async () => '<html></html>' } as unknown as HttpClient;
  const h = describeHandler(s, http);
  await h({ id: 1, kind: 'describe', lane: '', jobId: a, attempts: 1 }); await h({ id: 2, kind: 'describe', lane: '', jobId: b, attempts: 1 });
  assert.deepEqual([s.job(a)!.status, s.job(b)!.status], ['closed', 'needs_description']);
});

test('a source that breaks halfway keeps the jobs it already gave', async () => {
  const s = new Store(':memory:');
  const src = { id: 'fake', async *list() { yield listing(); throw new Error('connection lost'); } };

  const r = await scan(s, {} as HttpClient, [src], config);

  assert.equal(s.jobs().length, 1);
  assert.deepEqual(r.errors, ['Couldn’t read the fake job list. connection lost. Jobs you already have are fine.']);
});

test('job type: real titles, with unsure as its own answer', () => {
  const cases = { internship: ['Software Engineer Intern', 'Associate Product Manager Intern', 'Intern, Product Manager', 'Student Developer', 'Data Analyst (Co-op)', 'Developer, 16-month PEY', 'Stage - Développement logiciel'],
    unknown: ['Student Recruiter', 'Co-op Program Coordinator', 'Campus Hire, Technology', 'Technology Analyst, Summer 2027'], full_time: ['Software Developer', 'Internal Tools Engineer', 'Account Executive'] };

  for (const [kind, titles] of Object.entries(cases)) for (const title of titles) assert.equal(kindFromTitle(title), kind, title);
});
