import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError } from '../src/core/http.ts';
import { lengthsIn } from '../src/core/lengths.ts';
import { hasWord, jobKey, postingId } from '../src/core/matching.ts';
import { htmlToText } from '../src/core/text.ts';
import type { BoardRef, HttpClient, Listing, SearchConfig } from '../src/core/types.ts';
import type { LogoHttp } from '../src/logos/logos.ts';
import { greenhouseRef } from '../src/sources/details/greenhouse.ts';
import { parseJobPosting, parseMicrodata } from '../src/sources/details/jsonld.ts';
import { workdayApiUrl } from '../src/sources/details/workday.ts';
import { detailAdapterFor } from '../src/sources/index.ts';
import { boards, kindFromTitle } from '../src/sources/listings/boards.ts';
import { parseCoawp } from '../src/sources/listings/coawp.ts';
import { closePast, takeDetail } from '../server/store.ts';
import { SOURCES } from '../server/worker.ts';
import { engine, listing } from './engine.ts';
import { page, reader, source } from './reading.ts';

const MIN = 60_000,
  HOUR = 60 * MIN;
/** Four listings saved from coawp.com on 30 December 2026, CC BY 4.0. */
const saved = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/coawp.json'), 'utf8')) as Record<
  string,
  unknown
>[];
/** A pretend web. `json` answers lists and feeds, `text` answers pages. */
const web = (json: (url: string) => unknown, text: (url: string) => string = () => page()): HttpClient & LogoHttp => ({
  json: async <T>(url: string) => json(url) as T,
  text: async (url: string) => text(url),
  bytes: async () => {
    throw new Error('offline');
  },
});
const real = (id: string) => SOURCES.find((s) => s.id === id)!;
const shown = async (e: { browser: Awaited<ReturnType<typeof engine>>['browser'] }) =>
  (await e.browser()('GET', '/jobs')).data as { total: number; jobs: Record<string, any>[] };

/* ---------- coawp.com ---------- */
test('the saved Canadian list is read in full', () => {
  const jobs = parseCoawp(saved);

  assert.deepEqual(
    jobs.map((j) => [j.company, j.terms, j.lengths, j.locations, j.category]),
    [
      ['Celestica', ['Summer 2027'], [16], ['Toronto, ON'], 'Product'],
      ['Turner & Townsend', [], [], ['Toronto, ON'], 'AI/ML/Data'],
      ['PCL Construction', ['Summer 2027'], [4, 12], ['Edmonton, AB'], 'AI/ML/Data'],
      ['Celestica', ['Summer 2027'], [13], ['Ontario', 'Remote in Canada'], 'AI/ML/Data'],
    ],
  );
  assert.equal(jobs[0]!.title, 'Communication Enablement – Business Excellence, Intern');
  assert.equal(jobs[0]!.postedAt, Date.UTC(2026, 11, 29));
  assert.ok(jobs.every((j) => j.kind === 'internship' && j.source === 'coawp' && j.url.startsWith('https://')));
});
test('an empty list is fine, a changed one is reported, and one bad row is skipped', () => {
  assert.deepEqual(parseCoawp([]), []);
  for (const changed of ['<html>', null, { jobs: [] }, [{ employer: 'X', role: 'Y' }]])
    assert.throws(() => parseCoawp(changed), /changed format/, JSON.stringify(changed));

  const bad = [
    null,
    'words',
    { company: 'X' },
    { company: 'X', title: 'Y', apply_url: 'javascript:alert(1)' },
    { company: 'X', title: 'Y', apply_url: 'https://' },
    { company: 7, title: 'Y', apply_url: 'https://x.example/1' },
  ];
  assert.deepEqual(parseCoawp([...bad, ...saved]), parseCoawp(saved));
});
test('odd values in a row are left out, and the job stays', () => {
  const [j] = parseCoawp([
    { ...saved[0], posted: 'soon', lengths: [4, 'x', -1, 99, 4.5], terms: 'Summer 2027', category: 'gardening' },
  ]);

  assert.deepEqual([j!.postedAt, j!.lengths, j!.terms, j!.category], [null, [4], [], null]);
});
test('the coawp.com list reaches the job page, with credit', async (t) => {
  const asked: string[] = [];
  const e = await reader(t, {
    http: web((url) => {
      asked.push(url);
      if (url.includes('smartrecruiters')) return { name: 'x', jobAd: { sections: { a: { text: 'We build. ' } } } };
      return saved;
    }),
    sources: [real('coawp')],
  });

  assert.ok(asked[0]!.startsWith('https://raw.githubusercontent.com/coawp-com/'), asked[0]);
  const { total, jobs } = await shown(e);
  assert.equal(total, 4);
  assert.deepEqual(jobs.map((j) => j.company).sort(), [
    'Celestica',
    'Celestica',
    'PCL Construction',
    'Turner & Townsend',
  ]);
  const pcl = jobs.find((j) => j.company === 'PCL Construction')!;
  assert.deepEqual([pcl.title, pcl.term, pcl.months], ['Data Science, Intern', 'Summer 2027', [4, 12]]);
  assert.deepEqual((await e.job(pcl.id)).sources, [{ name: 'coawp.com', credit: 'https://coawp.com' }]);
  assert.deepEqual((await e.browser()('GET', '/sources')).data[0].problem, false);
});
test('when the coawp.com list breaks, its jobs stay, the problem shows, and other lists carry on', async (t) => {
  let answer: unknown = saved;
  const e = await reader(t, {
    http: web((url) => (url.includes('coawp') ? answer : { name: 'x', jobAd: { sections: { a: { text: 'Words' } } } })),
    sources: [real('coawp'), source(() => [listing(1, { source: 'fine' })], 'fine', 'Fine')],
  });
  assert.equal((await shown(e)).total, 5);

  for (const broken of ['<html>', { jobs: [] }, [{ employer: 'X' }]]) {
    answer = broken;
    for (let i = 0; i < 3; i++) {
      e.pass(HOUR + 1);
      await e.settle();
    }
    assert.equal((await shown(e)).total, 5, JSON.stringify(broken));
    const sources = (await e.browser()('GET', '/sources')).data as { name: string; problem: boolean }[];
    assert.deepEqual(
      sources.map((s) => [s.name, s.problem]).sort(),
      [
        ['Fine', false],
        ['coawp.com', true],
      ],
      JSON.stringify(broken),
    );
  }
});
test('one link that cannot be read loses only its own job', async (t) => {
  const bad = { ...saved[0], title: 'Broken link', apply_url: 'https://jobs.lever.co/acme/%E0%A4%A' };
  const e = await reader(t, {
    http: web((url) =>
      url.includes('coawp') ? [bad, ...saved] : { name: 'x', jobAd: { sections: { a: { text: 'Words' } } } },
    ),
    sources: [real('coawp')],
  });

  const { total, jobs } = await shown(e);
  assert.equal(total, 4);
  assert.ok(!jobs.some((j) => j.title === 'Broken link'));
  assert.equal((await e.browser()('GET', '/sources')).data[0].problem, false);
});
test('a list where every link is broken closes nothing', async (t) => {
  const e = await engine(t);
  await e.scan([listing(1), listing(2)]);

  for (let i = 0; i < 3; i++) {
    const r = await e.scan([listing(3, { url: 'https://jobs.lever.co/%E0%A4%A' }), listing(4, { url: 'not a link' })]);
    assert.equal(r.closed, 0);
    assert.match(r.problem!, /empty/);
  }
  assert.equal((await shown(e)).total, 2);
});

/* ---------- Employers' own job feeds ---------- */
const SEARCH: SearchConfig = {
  kinds: [],
  terms: [],
  places: [],
  remoteCountry: null,
  lengths: [],
  categories: [],
  degrees: [],
  titleKeywords: [],
  excludeCompanies: [],
  excludeTitleWords: [],
  boards: [],
};
const read = async (http: HttpClient, refs: BoardRef[], report?: (problem: string) => void) => {
  const out: Listing[] = [];
  for await (const l of boards.list(http, { ...SEARCH, boards: refs }, report)) out.push(l);
  return out;
};
const FEEDS: Record<string, unknown> = {
  'https://boards-api.greenhouse.io/v1/boards/first/jobs?content=true': {
    jobs: [
      {
        title: 'Software Intern',
        absolute_url: 'https://boards.greenhouse.io/first/jobs/1',
        location: { name: 'Toronto' },
        content: '&lt;p&gt;Write &amp;amp; test&lt;/p&gt;',
        updated_at: '2026-12-01T00:00:00Z',
      },
    ],
  },
  'https://api.lever.co/v0/postings/second?mode=json': [
    {
      text: 'Data Co-op',
      hostedUrl: 'https://jobs.lever.co/second/2',
      createdAt: 5,
      descriptionPlain: 'About us',
      lists: [{ text: 'You have', content: '<li>SQL</li>' }],
      additionalPlain: 'Bye',
      categories: { location: 'Ottawa', allLocations: ['Ottawa', 'Montreal'] },
    },
  ],
  'https://api.ashbyhq.com/posting-api/job-board/third': {
    jobs: [
      {
        id: '3',
        title: 'Design Intern',
        jobUrl: 'https://jobs.ashbyhq.com/third/3',
        location: 'Calgary',
        secondaryLocations: [{ location: 'Remote' }],
        publishedAt: '2026-12-02T00:00:00Z',
        descriptionPlain: 'Draw things',
      },
    ],
  },
};
const feeds = web((url) => {
  if (FEEDS[url]) return FEEDS[url];
  throw new HttpError(404, url);
});
test('Greenhouse, Lever and Ashby feeds are each read in their own shape', async () => {
  const jobs = await read(feeds, [
    { provider: 'greenhouse', board: 'first', company: 'First Co' },
    { provider: 'lever', board: 'second' },
    { provider: 'ashby', board: 'third' },
  ]);

  assert.deepEqual(
    jobs.map((j) => [j.company, j.title, j.url, j.locations, j.postedAt, j.description]),
    [
      [
        'First Co',
        'Software Intern',
        'https://boards.greenhouse.io/first/jobs/1',
        ['Toronto'],
        Date.UTC(2026, 11, 1),
        'Write & test',
      ],
      [
        'second',
        'Data Co-op',
        'https://jobs.lever.co/second/2',
        ['Ottawa', 'Montreal'],
        5,
        'About us\n\nYou have\n• SQL\n\nBye',
      ],
      [
        'third',
        'Design Intern',
        'https://jobs.ashbyhq.com/third/3',
        ['Calgary', 'Remote'],
        Date.UTC(2026, 11, 2),
        'Draw things',
      ],
    ],
  );
});
test('one broken company page does not lose the others, and is still reported', async () => {
  const problems: string[] = [];

  const jobs = await read(
    feeds,
    [
      { provider: 'greenhouse', board: 'first' },
      { provider: 'lever', board: 'typo' },
      { provider: 'ashby', board: 'third' },
    ],
    (p) => problems.push(p),
  );

  assert.deepEqual(
    jobs.map((j) => j.title),
    ['Software Intern', 'Design Intern'],
  );
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /“typo” on Lever/);
});
test('an employer feed that fails says so and closes nothing', async (t) => {
  const url = 'https://api.lever.co/v0/postings/waabi?mode=json';
  let up = true;
  const e = await reader(t, {
    http: web((asked) => {
      if (!up || asked !== url) throw new HttpError(500, asked);
      return [
        {
          text: 'Robotics Intern',
          hostedUrl: 'https://jobs.lever.co/waabi/1',
          descriptionPlain: 'Help robots',
          categories: { location: 'Toronto, ON' },
        },
      ];
    }),
    sources: [real('lever:waabi')],
  });
  assert.equal((await shown(e)).total, 1);

  up = false;
  for (let i = 0; i < 4; i++) {
    e.pass(HOUR + 1);
    await e.settle();
  }

  assert.equal((await shown(e)).total, 1);
  assert.equal((await e.browser()('GET', '/sources')).data[0].problem, true);
});
test('only student jobs in Canada are taken from an employer feed', async (t) => {
  const post = (text: string, location: string, n: number) => ({
    text,
    hostedUrl: `https://jobs.lever.co/waabi/${n}`,
    descriptionPlain: 'Words',
    categories: { location },
  });
  const e = await reader(t, {
    http: web(() => [
      post('Robotics Intern', 'Toronto, ON', 1),
      post('Robotics Intern', 'San Francisco, CA', 2),
      post('Staff Engineer', 'Toronto, ON', 3),
      post('Student Recruiter', 'Toronto, ON', 4),
      post('Developer Co-op', 'Remote in Canada', 5),
    ]),
    sources: [real('lever:waabi')],
  });

  assert.deepEqual((await shown(e)).jobs.map((j) => j.title).sort(), ['Developer Co-op', 'Robotics Intern']);
});
test('job type is read from the role, with unsure as its own answer', () => {
  const cases = {
    internship: [
      'Software Engineer Intern',
      'Associate Product Manager Intern',
      'Intern, Product Manager',
      'Student Developer',
      'Data Analyst (Co-op)',
      'Developer, 16-month PEY',
      'Software Developer, PEY',
      'Stage - Développement logiciel',
    ],
    unknown: [
      'Student Recruiter',
      'Student Success Manager',
      'Intern Program Manager',
      'Co-op Program Coordinator',
      'Campus Hire, Technology',
      'Technology Analyst, Summer 2027',
      'Summer Analyst 2027',
    ],
    full_time: ['Software Developer', 'Internal Tools Engineer', 'Account Executive'],
  };

  for (const [kind, titles] of Object.entries(cases))
    for (const title of titles) assert.equal(kindFromTitle(title), kind, title);
});
test('a length is read from a title only when it is stated', () => {
  assert.deepEqual(lengthsIn('Technology Intern Summer 2027 (12-16 Months)'), [12, 16]);
  assert.deepEqual(lengthsIn('Developer - May 2027 - 4 or 8 month co-op'), [4, 8]);
  assert.deepEqual(lengthsIn('Software Intern, Summer 2027'), []);
});
test('whole words are found, accents or not', () => {
  assert.equal(hasWord('Internal Tools', 'intern'), false);
  assert.equal(hasWord('Montréal, QC', 'Montreal'), true);
});

/* ---------- Reading one job page ---------- */
test('each link is read through the right door', () => {
  assert.equal(
    workdayApiUrl(new URL('https://sunlife.wd3.myworkdayjobs.com/en-US/Campus/job/Waterloo/Role_1/apply/x')),
    'https://sunlife.wd3.myworkdayjobs.com/wday/cxs/sunlife/Campus/job/Waterloo/Role_1',
  );
  assert.deepEqual(greenhouseRef(new URL('https://app.careerpuck.com/job-board/lyft/job/88?gh_jid=88')), {
    board: 'lyft',
    id: '88',
  });
  assert.deepEqual(greenhouseRef(new URL('https://stripe.com/jobs/search?gh_jid=5')), { board: 'stripe', id: '5' });

  const door = (url: string) => detailAdapterFor(new URL(url)).id;
  assert.deepEqual(
    [
      'https://a.wd1.myworkdayjobs.com/S/job/T/Dev_R1',
      'https://boards.greenhouse.io/acme/jobs/1',
      'https://jobs.lever.co/acme/1',
      'https://jobs.ashbyhq.com/acme/480d9d41-33d0-429a-8883-7f9ec305a30f',
      'https://jobs.smartrecruiters.com/Acme/744000169267954-dev',
      'https://acme.bamboohr.com/careers/7',
      'https://careers.ibm.com/x',
    ].map(door),
    ['workday', 'greenhouse', 'lever', 'ashby', 'smartrecruiters', 'bamboohr', 'jsonld'],
  );
});
test('job data in a page is found, and its markup and scripts are left behind', () => {
  const words = 'Build things. '.repeat(10);
  const d = parseJobPosting(
    `<script type="application/ld+json">not json</script><script type="application/ld+json">{"@graph":[{"@type":"JobPosting","title":"Dev","description":"<p>${words}</p>"}]}</script>`,
  );
  assert.deepEqual([d?.title, d?.description], ['Dev', words.trim()]);

  const micro = parseMicrodata(
    `<div itemscope itemtype="http://schema.org/JobPosting"><span itemprop="description"><span class="x"><p>${words}</p></span><p>End</p></span><p>Footer</p></div>`,
  );
  assert.match(micro!.description, /End$/);
  assert.equal(htmlToText('<a>Title</a><p>Company</p>'), 'Title\nCompany');
  assert.equal(htmlToText('<ul><li>A &amp; B</li></ul><script>evil()</script>'), '• A & B');
});

/* ---------- One posting is one job ---------- */
test('one posting has one key across link variants, and other postings keep their own', () => {
  assert.equal(jobKey('https://jobs.lever.co/a/1/apply?utm_source=x'), jobKey('https://jobs.lever.co/a/1'));
  assert.equal(
    jobKey('https://x.wd3.myworkdayjobs.com/en-US/Site/job/T/R_1'),
    jobKey('https://x.wd3.myworkdayjobs.com/Site/job/T/R_1'),
  );
  assert.notEqual(jobKey('https://stripe.com/jobs/search?gh_jid=1'), jobKey('https://stripe.com/jobs/search?gh_jid=2'));
  const greenhouse = [
    'https://boards.greenhouse.io/acme/jobs/123',
    'https://job-boards.greenhouse.io/acme/jobs/123',
    'https://boards.greenhouse.io/embed/job_app?for=acme&token=123',
  ].map(jobKey);
  assert.equal(new Set(greenhouse).size, 1);
});
test('the same requisition is one posting, and different requisitions never merge', () => {
  const rbc = (s: string) => postingId(`https://rbc.wd3.myworkdayjobs.com/${s}`);

  assert.equal(rbc('Site/job/T/Dev_R-0000123456-1'), rbc('en-US/Other/job/T/Dev_R-0000123456/apply'));
  assert.notEqual(rbc('Site/job/T/Dev_R-0000123456'), rbc('Site/job/T/Dev_R-0000123457'));
  assert.notEqual(postingId('https://bmo.wd3.myworkdayjobs.com/S/job/T/Dev_R123'), rbc('S/job/T/Dev_R123'));
  assert.equal(
    postingId('https://boards.greenhouse.io/acme/jobs/9'),
    postingId('https://boards.greenhouse.io/embed/job_app?for=acme&token=9'),
  );
  assert.equal(postingId('https://example.com/careers'), null);
});
const OTHER = { id: 'lever:x', name: 'X' };
/** One Workday job, as two lists link to it. The second list knows the length and the first knows the term. */
const TERM = listing(1, { url: 'https://x.wd3.myworkdayjobs.com/S/job/T/Dev_R123', terms: ['Summer 2027'] }),
  LENGTH = listing(1, {
    source: OTHER.id,
    url: 'https://x.wd3.myworkdayjobs.com/en-US/S/job/T/Dev_R123-1',
    terms: [],
    lengths: [4],
  });
test('two lists with one job save it once, and the one that knows less takes nothing away', async (t) => {
  const e = await engine(t);

  await e.scan([TERM]);
  await e.scan([LENGTH], OTHER);

  const { total, jobs } = await shown(e);
  assert.equal(total, 1);
  assert.equal(jobs[0]!.term, 'Summer 2027');
});
test('two lists with one job keep what each of them knows, whichever comes first', async (t) => {
  for (const order of ['term first', 'length first']) {
    const e = await engine(t);

    if (order === 'term first') await e.scan([TERM]);
    await e.scan([LENGTH], OTHER);
    if (order === 'length first') await e.scan([TERM]);

    const [j] = (await shown(e)).jobs;
    assert.deepEqual([j!.term, j!.months], ['Summer 2027', [4]], order);
    const { facts } = (await e.browser()('GET', '/jobs/1')).data;
    assert.equal(facts.term.quote, 'Listed as Summer 2027', 'no single list gets the credit for both');
    // Reading the page afterwards keeps both.
    await takeDetail(e.db, 1, 'We build useful tools.', e.now());
    const [after] = (await shown(e)).jobs;
    assert.deepEqual([after!.term, after!.months], ['Summer 2027', [4]], order);
  }
});
test('a second list never replaces a term or length that is already known', async (t) => {
  const e = await engine(t);

  await e.scan([{ ...TERM, lengths: [8] }]);
  await e.scan([{ ...LENGTH, terms: ['Fall 2027'], lengths: [4] }], OTHER);

  const [j] = (await shown(e)).jobs;
  assert.deepEqual([j!.term, j!.months], ['Summer 2027', [8]]);
});

/* ---------- When a job closes ---------- */
test('looking twice adds nothing, and what I did with a job stays', async (t) => {
  const e = await engine(t),
    a = await e.person('ana');
  assert.equal((await e.scan([listing(1), listing(2)])).added, 2);
  assert.equal((await a('PUT', '/applications/1', { stage: 'applied' })).status, 200);

  assert.equal((await e.scan([listing(1), listing(2)])).added, 0);

  assert.equal((await a('GET', '/jobs')).data.jobs.find((j: { id: number }) => j.id === 1).stage, 'applied');
});
test('two misses that are not in a row do not close a job', async (t) => {
  const e = await engine(t),
    both = [listing(1), listing(2)];
  await e.scan(both);

  await e.scan([listing(2)]);
  await e.scan(both);
  await e.scan([listing(2)]);

  assert.equal((await shown(e)).total, 2);
});
test('an empty list never closes a job, however few it had', async (t) => {
  for (const n of [1, 2, 9, 10, 30]) {
    const e = await engine(t);
    await e.scan(Array.from({ length: n }, (_, i) => listing(i + 1)));

    for (let i = 0; i < 4; i++) {
      const r = await e.scan([]);
      assert.equal(r.closed, 0, `${n} jobs`);
      assert.match(r.problem!, /empty/);
    }
    assert.equal((await shown(e)).total, n);
  }
});
test('a list that has always been empty is not a problem', async (t) => {
  const e = await engine(t);

  assert.equal((await e.scan([])).problem, null);
});
test('a list is looked at every hour, not sooner, even after a restart', async (t) => {
  let looks = 0;
  const o = {
    http: web(() => []),
    sources: [
      source(() => {
        looks++;
        return [];
      }),
    ],
  };
  const e = await reader(t, o);
  assert.equal(looks, 1);

  await e.w.stop();
  e.pass(30 * MIN);
  const again = await reader(t, o, e);
  assert.equal(looks, 1, 'closing and opening Workterm is not a reason to ask again');
  e.pass(29 * MIN);
  await again.settle();
  assert.equal(looks, 1);
  e.pass(2 * MIN);
  await again.settle();
  assert.equal(looks, 2);
});
/** One job, always on its list, whose page a test can change. Its page is read every week. */
async function onePage(t: test.TestContext, first: string) {
  let now: string | null = first;
  const http = web(
    () => [],
    (url) => {
      if (now === null) throw new HttpError(410, url);
      return page(now);
    },
  );
  const e = await reader(t, { http, sources: [source(() => [listing(1)])] });
  const later = async (ms: number) => {
    e.pass(ms + 1);
    await e.settle();
  };
  return { ...e, later, change: (words: string | null) => (now = words), closed: async () => (await e.job(1)).closed };
}
const WORDS = 'We build useful tools for people. '.repeat(5),
  WEEK = 7 * 24 * HOUR;
const due = (day: string) => `${WORDS}</p><p>Application deadline: January ${day}, 2027</p><p>`;
test('a job whose own page is gone stays closed while a list still has it, until the page is back', async (t) => {
  const { later, change, closed, job } = await onePage(t, WORDS);
  assert.equal(await closed(), false);

  change(null);
  await later(WEEK);
  assert.equal(await closed(), false, 'one missing page is not enough');
  await later(HOUR);
  assert.equal(await closed(), true, 'closed after its page was missing twice');
  for (let i = 0; i < 5; i++) await later(HOUR);
  assert.equal(await closed(), true, 'and still closed hours later');
  await later(WEEK);
  await later(WEEK);
  assert.equal(await closed(), true, 'and weeks later');
  assert.deepEqual(
    (await job(1)).changes.map((c: { what: string }) => c.what),
    ['Closed'],
    'closed once, not again and again',
  );

  change(WORDS);
  await later(WEEK);
  assert.equal(await closed(), false, 'the page can be read again');
});
test('a job whose deadline has passed stays closed while a list still has it, until the deadline moves', async (t) => {
  const { later, change, closed, job } = await onePage(t, due('5'));
  assert.equal((await job(1)).deadline, '2027-01-05');

  await later(WEEK + 2 * 24 * HOUR);
  for (let i = 0; i < 5; i++) await later(HOUR);
  assert.equal(await closed(), true);
  assert.equal((await job(1)).changes.filter((c: { what: string }) => c.what === 'Open again').length, 0);

  change(due('30'));
  await later(WEEK);
  assert.deepEqual([await closed(), (await job(1)).deadline], [false, '2027-01-30']);
});
test('a later deadline in an employer’s own feed opens a job again', async (t) => {
  const e = await engine(t),
    post = (day: number) => listing(1, { description: `We need help.\nApplication deadline: January ${day}, 2027` }),
    closed = async () => (await e.browser()('GET', '/jobs/1')).data.closed;
  await e.scan([post(5)]);
  e.pass(10 * 24 * HOUR);
  await closePast(e.db, e.now());
  assert.equal(await closed(), true);

  await e.scan([post(5)]);
  assert.equal(await closed(), true);
  await e.scan([post(6)]);
  assert.equal(await closed(), true, 'a later day that has also passed');
  await e.scan([post(30)]);
  assert.equal(await closed(), false);
});
test('a closed job no list has is not looked at any more', async (t) => {
  let list = [listing(1), listing(2)];
  const asked: string[] = [];
  const e = await reader(t, {
    http: web(
      () => [],
      (url) => {
        asked.push(url);
        return page();
      },
    ),
    sources: [source(() => list)],
  });
  list = [listing(2)];
  for (let i = 0; i < 2; i++) {
    e.pass(HOUR + 1);
    await e.settle();
  }
  assert.equal((await e.job(1)).closed, true);

  for (let i = 0; i < 3; i++) {
    e.pass(WEEK);
    await e.settle();
  }

  assert.equal(asked.filter((u) => u === listing(1).url).length, 1);
});
test('posts on Oracle, UKG and Dayforce pages are read, which have no schema.org data', async () => {
  const read = (url: string, body: unknown) => {
    const asked: string[] = [],
      give = (u: string) => (asked.push(u), body);
    return detailAdapterFor(new URL(url))
      .fetch(new URL(url), web(give, give as (u: string) => string))
      .then((d) => ({ ...d, asked }));
  };
  const o = await read('https://acme.fa.ca2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_3/job/24', {
    items: [
      {
        Title: 'Student',
        ExternalDescriptionStr: '<p>Count boxes.</p>',
        ExternalQualificationsStr: '<ul><li>Excel</li></ul>',
      },
    ],
  });
  assert.match(o.asked[0]!, /^https:\/\/acme\.fa\.ca2\.oraclecloud\.com\/hcmRestApi\/.*Id=%2224%22,siteNumber=CX_3$/);
  assert.match(o.description, /^Count boxes\.\n\n## Qualifications\n+• Excel$/);

  const u = await read(
    'https://recruiting.ultipro.ca/ACM1/JobBoard/a-b/OpportunityDetail?opportunityId=c-d',
    `<script>var x = new US.Opportunity.CandidateOpportunityDetail({"Title":"Tester","Description":"\\u003cp\\u003eFind {bugs} and \\"odd\\" things.\\u003c/p\\u003e"}); go({});</script>`,
  );
  assert.deepEqual([u.title, u.description], ['Tester', 'Find {bugs} and "odd" things.']);

  const content = {
      jobTitle: 'Analyst',
      jobDescriptionHeader: null,
      jobDescription: '<p>Read charts.</p>',
      jobDescriptionFooter: '<p>Thanks.</p>',
    },
    data = {
      props: { pageProps: { dehydratedState: { queries: [{}, { state: { data: { jobPostingContent: content } } }] } } },
    };
  const d = await read(
    'https://jobs.dayforcehcm.com/en-US/acme/CANDIDATEPORTAL/jobs/7',
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script>`,
  );
  assert.deepEqual([d.title, d.description], ['Analyst', 'Read charts.\n\nThanks.']);

  for (const url of [
    'https://acme.fa.ca2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_3/job/24',
    'https://recruiting.ultipro.ca/ACM1/JobBoard/a-b/OpportunityDetail?opportunityId=c-d',
    'https://jobs.dayforcehcm.com/en-US/acme/CANDIDATEPORTAL/jobs/7',
  ])
    await assert.rejects(read(url, url.includes('oracle') ? { items: [] } : '<p>Gone</p>'), /no description/);
});
