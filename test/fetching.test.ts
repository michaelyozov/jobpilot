import test from 'node:test';
import assert from 'node:assert/strict';
import { BlockedAddress, HumanOnly, isPrivateAddress, PoliteHttp, providerFor, RetryLater } from '../src/core/http.ts';
import { politeHttp } from '../server/worker.ts';
import { engine, listing } from './engine.ts';
import { network, page, reader, source } from './reading.ts';

const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;
type Answer = Response | ((url: string, headers: Headers) => Response);
/** A client with a pretend network and clock. Waiting moves the clock, and every request that gets out is written down. */
function client(answer: Answer[] | ((url: string, headers: Headers) => Response)) {
  let time = 0;
  const calls: { url: string; at: number }[] = [];
  const http = new PoliteHttp({
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
    random: () => 0,
    checkAddress: async () => {},
    fetch: (async (u: URL, init: RequestInit) => {
      calls.push({ url: String(u), at: time });
      const a = typeof answer === 'function' ? answer : answer.shift()!;
      return typeof a === 'function' ? a(String(u), new Headers(init.headers)) : a;
    }) as unknown as typeof fetch,
  });
  return { http, calls, pass: (ms: number) => (time += ms), now: () => time };
}
const ok = () => new Response('ok');
const slowDown = (after?: string) =>
  new Response('', { status: 429, headers: after === undefined ? {} : { 'retry-after': after } });
const moved = (to: string) => new Response(null, { status: 302, headers: { location: to } });
const until = (ms: number) => (e: unknown) => {
  assert.ok(e instanceof RetryLater, String(e));
  assert.equal(e.until, ms);
  return true;
};

/** The real address check, and a list of what got past it. Nothing real is ever asked, and nobody waits. */
function guarded(answer: () => Response = ok) {
  const asked: string[] = [];
  const http = new PoliteHttp({
    sleep: async () => {},
    fetch: (async (u: URL) => {
      asked.push(String(u));
      return answer();
    }) as unknown as typeof fetch,
  });
  return { http, asked };
}

/* ---------- Addresses inside someone's own network ---------- */
test('addresses on this computer or a home network are private, and public ones are not', () => {
  for (const ip of [
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '127.8.8.8',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '::',
    '::1',
    'fc00::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
    '::ffff:7f00:1',
    '::ffff:c0a8:101',
  ])
    assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ['1.1.1.1', '172.15.0.1', '172.32.0.1', '192.169.0.1', '2606:4700:4700::1111', '::ffff:1.1.1.1'])
    assert.equal(isPrivateAddress(ip), false, ip);
});
test('a private address is refused before anything is asked, however it is written', async () => {
  const { http, asked } = guarded();

  for (const url of [
    'https://127.0.0.1/',
    'https://2130706433/',
    'https://0x7f.1/',
    'https://[::1]/',
    'https://[::ffff:127.0.0.1]/',
    'https://10.0.0.8/admin',
    'https://169.254.169.254/latest/meta-data',
    'https://localhost/',
  ]) {
    await assert.rejects(http.text(url), /private address/, url);
    await assert.rejects(http.json(url), /private address/, url);
    await assert.rejects(http.bytes(url, 1000), /private address/, url);
  }
  assert.deepEqual(asked, []);
});
test('a page that is not https is refused', async () => {
  const { http, asked } = guarded();

  await assert.rejects(http.text('http://93.184.216.34/'), /non-HTTPS/);
  assert.deepEqual(asked, []);
});
test('a public page cannot send Workterm on to a private address', async () => {
  const { http, asked } = guarded(() => moved('https://127.0.0.1/admin'));

  await assert.rejects(http.text('https://93.184.216.34/'), /private address/);
  assert.deepEqual(asked, ['https://93.184.216.34/']);
});
test('the client the engine really uses refuses private addresses too, and says what it is', async (t) => {
  const sent: Headers[] = [];
  t.mock.method(globalThis, 'fetch', async (_: URL, init: RequestInit) => {
    sent.push(new Headers(init.headers));
    return ok();
  });

  await assert.rejects(politeHttp().text('https://127.0.0.1/'), /private address/);
  assert.equal(sent.length, 0);
  assert.equal(await politeHttp().text('https://93.184.216.34/'), 'ok');
  assert.match(sent[0]!.get('user-agent')!, /^Workterm/);
});

/* ---------- Sites that don't allow it ---------- */
test('LinkedIn, Indeed and Glassdoor are never asked for anything', async () => {
  const { http, calls } = client(() => ok());

  for (const url of [
    'https://linkedin.com/jobs/view/1',
    'https://www.linkedin.com/jobs/view/1',
    'https://ca.linkedin.com/jobs/view/1',
    'https://WWW.LinkedIn.com/jobs/view/1',
    'https://indeed.com/viewjob?jk=1',
    'https://ca.indeed.com/viewjob?jk=1',
    'https://glassdoor.com/job-listing/1',
    'https://www.glassdoor.ca/job-listing/1',
    'https://www.glassdoor.co.uk/job-listing/1',
  ]) {
    await assert.rejects(http.text(url), BlockedAddress, url);
    await assert.rejects(http.json(url), BlockedAddress, url);
    await assert.rejects(http.bytes(url, 1000), BlockedAddress, url);
  }
  assert.deepEqual(calls, []);
});
test('a link that leads to LinkedIn, Indeed or Glassdoor stops before it gets there', async () => {
  for (const to of ['https://www.linkedin.com/jobs/1', 'https://ca.indeed.com/1', 'https://www.glassdoor.ca/1']) {
    const { http, calls } = client([moved(to), ok()]);

    await assert.rejects(http.text('https://jobs.example.com/1'), BlockedAddress, to);
    assert.deepEqual(
      calls.map((c) => c.url),
      ['https://jobs.example.com/1'],
    );
  }
});
test('a site whose name only looks similar can still be read', async () => {
  const { http } = client(() => ok());

  for (const url of ['https://notlinkedin.com/', 'https://linkedin.com.example.org/', 'https://indeed.example.com/'])
    assert.equal(await http.text(url), 'ok', url);
});
test('their addresses in every country are refused too', async () => {
  const { http, calls } = client(() => ok());

  for (const host of [
    'www.indeed.ca',
    'indeed.co.uk',
    'indeed.com.au',
    'indeed.fr',
    'de.indeed.com',
    'linkedin.cn',
    'fr.linkedin.com',
    'lnkd.in',
    'glassdoor.com.au',
    'www.glassdoor.co.in',
    'glassdoor.de',
  ])
    await assert.rejects(http.text(`https://${host}/viewjob?jk=1`), BlockedAddress, host);
  assert.deepEqual(calls, []);
});
test('a dot at the end of the name does not get around the refusal, or the pace', async () => {
  const { http, calls } = client(() => ok());

  for (const host of ['www.linkedin.com.', 'www.indeed.ca.', 'www.glassdoor.co.uk.'])
    await assert.rejects(http.text(`https://${host}/jobs/view/1`), BlockedAddress, host);
  assert.deepEqual(calls, []);
  assert.equal(providerFor('https://a.wd1.myworkdayjobs.com./1'), 'workday');
});

/* ---------- Going slowly ---------- */
test('employers on one platform share a limit, and other sites have their own', async () => {
  const { http, calls } = client(() => ok());

  await Promise.all([
    http.text('https://rbc.wd3.myworkdayjobs.com/1'),
    http.text('https://bmo.wd3.myworkdayjobs.com/2'),
    http.text('https://jobs.example.com/1'),
  ]);

  const at = (host: string) => calls.find((c) => c.url.includes(host))!.at;
  assert.equal(at('bmo') - at('rbc'), 10_000, 'Workday gets ten seconds between pages');
  assert.equal(at('jobs.example.com'), 0, 'another site does not wait for Workday');
});
test('each platform is known by its name, whichever employer is on it', () => {
  assert.equal(providerFor('https://rbc.wd3.myworkdayjobs.com/x'), 'workday');
  assert.equal(providerFor('https://boards.greenhouse.io/acme/jobs/1'), 'greenhouse');
  assert.equal(providerFor('https://boards-api.greenhouse.io/v1/boards/acme/jobs'), 'greenhouse');
  assert.equal(providerFor('https://api.lever.co/v0/postings/acme'), 'lever');
  assert.equal(providerFor('https://jobs.ashbyhq.com/acme/1'), 'ashby');
  assert.equal(providerFor('https://careers.example.com/1'), 'careers.example.com');
});
test('an ordinary site gets a second and a half between pages', async () => {
  const { http, calls } = client(() => ok());

  for (const n of [1, 2, 3]) await http.text(`https://jobs.example.com/${n}`);

  assert.deepEqual(
    calls.map((c) => c.at),
    [0, 1_500, 3_000],
  );
});
test('after a 429 nothing is asked until the time the site gave', async () => {
  const { http, calls, pass } = client([slowDown('120'), ok()]),
    url = 'https://jobs.example.com/1';

  await assert.rejects(http.text(url), until(120_000));
  pass(119_999);
  await assert.rejects(http.text(url), until(120_000));
  await assert.rejects(http.text('https://jobs.example.com/2'), until(120_000), 'the whole site waits, not one page');
  assert.equal(calls.length, 1);

  pass(1);
  assert.equal(await http.text(url), 'ok');
});
test('a site that says slow down again and again is left alone for longer each time, up to half an hour', async () => {
  const { http, pass, now } = client(() => slowDown()),
    waits: number[] = [];

  for (let i = 0; i < 7; i++) {
    const at: number = await http.text('https://jobs.example.com/1').then(
      () => assert.fail('it should wait'),
      (e: RetryLater) => e.until,
    );
    waits.push((at - now()) / MIN);
    pass(at - now());
  }

  assert.deepEqual(waits, [1, 2, 4, 8, 16, 30, 30]);
});
test('a "too busy" answer counts as slow down, and so does a date instead of seconds', async () => {
  const busy = client([new Response('', { status: 503 })]);
  await assert.rejects(busy.http.text('https://jobs.example.com/1'), until(60_000));

  // The pretend clock starts at 1 January 1970, 00:00 UTC.
  const dated = client([slowDown('Thu, 01 Jan 1970 00:05:00 GMT')]);
  await assert.rejects(dated.http.text('https://jobs.example.com/1'), until(300_000));
});
test('one good answer ends the longer waits', async () => {
  const { http, pass } = client([slowDown(), slowDown(), ok(), slowDown()]),
    ask = (n: number) => http.text(`https://jobs.example.com/${n}`);
  await assert.rejects(ask(1), until(60_000));
  pass(60_000);
  await assert.rejects(ask(1), until(180_000));
  pass(120_000);
  await ask(1);
  pass(20_000);

  await assert.rejects(ask(2), until(260_000), 'one minute again, not four');
});
test('the pace stays slower after a 429', async () => {
  const { http, calls, pass } = client([slowDown(), ok(), ok()]),
    url = 'https://a.wd1.myworkdayjobs.com/';

  await assert.rejects(http.text(`${url}1`), RetryLater);
  pass(60_000);
  await http.text(`${url}1`);
  await http.text(`${url}2`);

  const gap = calls[2]!.at - calls[1]!.at;
  assert.ok(gap > 14_000 && gap <= 15_000, `${gap} ms, where ten seconds was too fast`);
});

/* ---------- What comes back ---------- */
test('a page that asks for a human is a refusal, not a "try later"', async () => {
  const { http, calls } = client([new Response('', { status: 429, headers: { 'cf-mitigated': 'challenge' } })]);

  await assert.rejects(http.text('https://a.wd1.myworkdayjobs.com/1'), HumanOnly);
  assert.equal(calls.length, 1);
});
test('a download stops at its size limit', async () => {
  const { http } = client(() => new Response(Buffer.alloc(5000)));

  await assert.rejects(http.bytes('https://a.example/', 4999), /too large/);
  assert.equal((await http.bytes('https://b.example/', 5000)).body.length, 5000);
});
test('a site that keeps sending us in circles is given up on', async () => {
  const { http, calls } = client((url) => moved(`${url}x`));

  await assert.rejects(http.text('https://jobs.example.com/'), /Too many redirects/);
  assert.ok(calls.length <= 6, `${calls.length} requests`);
});
test('a list that has not changed is not downloaded again', async () => {
  const sent: (string | null)[] = [];
  const { http, pass } = client((url, headers) => {
    if (!url.endsWith('list.json')) return ok();
    sent.push(headers.get('if-none-match'));
    return headers.get('if-none-match') === '"v1"'
      ? new Response(null, { status: 304 })
      : new Response('[1]', { headers: { etag: '"v1"' } });
  });

  assert.deepEqual(await http.json('https://x.example/list.json', true), [1]);
  pass(HOUR);
  // Many other pages are read in between.
  for (let i = 0; i < 60; i++) await http.text(`https://y.example/${i}`);

  assert.deepEqual(await http.json('https://x.example/list.json', true), [1]);
  assert.deepEqual(sent, [null, '"v1"']);
});

/* ---------- The same rules, in the worker that reads job pages ---------- */
/** A worker whose only list has a job at each of these addresses. `calls` leaves out the companies' own front pages, asked for logos. */
async function reading(t: test.TestContext, urls: string[], answer: () => Response) {
  const e = await engine(t),
    { http, calls } = network(e, (url) => (urls.some((u) => hostOf(u) === hostOf(url)) ? answer() : ok()));
  const r = await reader(t, { http, sources: [source(() => urls.map((url, i) => listing(i + 1, { url })))] }, e);
  return { ...r, calls: () => calls.filter((c) => urls.some((u) => hostOf(u) === hostOf(c))) };
}
const hostOf = (url: string) => new URL(url).hostname;
const PAGE = () => new Response(page());

test('a job whose link goes to LinkedIn is listed, but its page is never opened', async (t) => {
  const { calls, job } = await reading(t, ['https://www.linkedin.com/jobs/view/1', 'https://jobs.example.com/2'], PAGE);

  assert.deepEqual(calls(), ['https://jobs.example.com/2']);
  assert.deepEqual([(await job(1)).detail, (await job(2)).detail], ['blocked', 'read']);
});
test('a 429 on a job page pauses that site in the worker, and the page is read later', async (t) => {
  let busy = true;
  const { calls, job, settle, pass } = await reading(t, ['https://jobs.example.com/1'], () =>
    busy ? slowDown('600') : PAGE(),
  );
  assert.deepEqual([calls().length, (await job(1)).detail], [1, 'waiting']);

  busy = false;
  pass(9 * MIN);
  await settle();
  assert.equal(calls().length, 1, 'nine minutes is not ten');
  pass(MIN + 1);
  await settle();
  assert.deepEqual([calls().length, (await job(1)).detail], [2, 'read']);
});
test('being told to slow down never uses up the tries a page gets', async (t) => {
  let answer = () => slowDown('600');
  const { job, settle, pass } = await reading(t, ['https://jobs.example.com/1'], () => answer());
  for (let i = 0; i < 3; i++) {
    pass(31 * MIN);
    await settle();
  }

  answer = () => new Response('', { status: 500 });
  pass(31 * MIN);
  await settle();
  assert.equal((await job(1)).detail, 'waiting', 'one real failure is not three');

  answer = PAGE;
  pass(31 * MIN);
  await settle();
  assert.equal((await job(1)).detail, 'read');
});
test('a page that asks for a human is left alone for a month', async (t) => {
  const { calls, job, settle, pass } = await reading(
    t,
    ['https://jobs.example.com/1'],
    () => new Response('', { status: 403, headers: { 'cf-mitigated': 'challenge' } }),
  );
  assert.deepEqual([calls().length, (await job(1)).detail], [1, 'blocked']);

  pass(29 * DAY);
  await settle();
  assert.equal(calls().length, 1);
});
const HUMAN = () => new Response('', { status: 403, headers: { 'cf-mitigated': 'challenge' } });
const WORKDAY = (n: number) => `https://a.wd1.myworkdayjobs.com/S/job/T/Dev_R${n}`;
test('one human check speaks for the whole platform, so its other jobs are not tried', async (t) => {
  const { calls, job } = await reading(t, [1, 2, 3].map(WORKDAY), HUMAN);

  assert.equal(calls().length, 1);
  for (const id of [1, 2, 3]) assert.equal((await job(id)).detail, 'blocked', `job ${id}`);
});
test('a platform that asked for a human is left alone for a week, even after a restart and for new jobs', async (t) => {
  const e = await engine(t),
    { http, calls } = network(e, (url) => (url.includes('workday') ? HUMAN() : url.includes('jobs.') ? PAGE() : ok())),
    asked = () => calls.filter((c) => c.includes('workday')).length;
  let list = [listing(1, { url: WORKDAY(1) })];
  const o = { http, sources: [source(() => list)] };
  const first = await reader(t, o, e);
  assert.equal(asked(), 1);
  await first.w.stop();

  list = [...list, listing(2, { url: WORKDAY(2) }), listing(3)];
  e.pass(6 * DAY);
  const again = await reader(t, o, e);

  assert.equal(asked(), 1, 'the new Workday job waits too');
  assert.deepEqual([(await again.job(2)).detail, (await again.job(3)).detail], ['blocked', 'read']);
  e.pass(DAY + 1);
  await again.settle();
  assert.equal(asked(), 2, 'after a week, one more try');
});
test('a job list that asks for a human is left alone for a week too', async (t) => {
  let looks = 0;
  const e = await engine(t),
    { http } = network(e, ok),
    list = source(() => {
      looks++;
      throw new HumanOnly('This site only lets people read its job pages, not apps');
    });
  const { settle } = await reader(t, { http, sources: [list] }, e);

  for (let i = 0; i < 6; i++) {
    e.pass(DAY);
    await settle();
  }
  assert.equal(looks, 1);
  assert.equal((await e.browser()('GET', '/sources')).data[0].problem, true);

  e.pass(DAY + 1);
  await settle();
  assert.equal(looks, 2);
});
