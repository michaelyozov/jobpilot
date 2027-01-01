/** Takes the README's pictures from the real app. Every company, job and person in them is invented. Run `npm run build`, then `npm run pictures`. */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import type { Browser, Page } from 'playwright';
import { chromium } from 'playwright';
import { launch } from '../src/resume/render.ts';
import { hueOf } from '../server/color.ts';
import { NOTHING_SAID } from '../server/setup.ts';
import { takeDetail, takeScan } from '../server/store.ts';
import { listing, LIST } from '../test/engine.ts';
import { SAM } from '../test/people.ts';
import { site } from '../test/site.ts';

const out = join(import.meta.dirname, '../docs/images/workterm'),
  DAY = 86_400_000,
  date = (n: number) => new Date(Date.now() + n * DAY).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }),
  long = (n: number) =>
    new Date(Date.now() + n * DAY).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
/** Company, color, shape, job, place, pay, work type, days left, what it asks for. */
const JOBS: [string, string, string, string, string, string, string, number, string[]][] = [
  [
    'Maple Robotics',
    '#c2413b',
    'M16 5l10 6v10l-10 6-10-6V11z',
    'Robotics Software Co-op',
    'Toronto, ON',
    '$28 to $34 per hour',
    'hybrid',
    20,
    ['Python and SQL', 'Experience with Git', 'Experience with Kubernetes', 'Unit testing', 'Clear communication'],
  ],
  [
    'Harbour Foods',
    '#1f6f8b',
    'M5 18c4-8 18-8 22 0-4 8-18 8-22 0z',
    'Data Analyst Intern',
    'Halifax, NS',
    '$25 per hour',
    'in person',
    6,
    ['Excel', 'SQL', 'Experience with Tableau'],
  ],
  [
    'Northwind Transit',
    '#4b4fc4',
    'M6 22L16 6l10 16h-6l-4-7-4 7z',
    'Web Developer Intern',
    'Ottawa, ON',
    '$27 per hour',
    'remote',
    31,
    ['Python or JavaScript', 'Git', 'Experience with React'],
  ],
  [
    'Lumen Health',
    '#a23b7a',
    'M13 6h6v7h7v6h-7v7h-6v-7H6v-6h7z',
    'Software Developer Co-op',
    'Waterloo, ON',
    '$30 per hour',
    'hybrid',
    12,
    ['Java', 'SQL', 'Experience with Docker'],
  ],
  [
    'Cedar Bank',
    '#2c7a4b',
    'M16 4l9 14h-5v9h-8v-9H7z',
    'Technology Analyst, Student',
    'Toronto, ON',
    '$29 per hour',
    'hybrid',
    45,
    ['Python', 'Excel', 'SQL'],
  ],
  [
    'Orbit Studio',
    '#d2622a',
    'M16 6a10 10 0 100 20 10 10 0 000-20zm0 6a4 4 0 110 8 4 4 0 010-8z',
    'Product Design Intern',
    'Vancouver, BC',
    '$26 per hour',
    'in person',
    24,
    ['Figma', 'Clear writing'],
  ],
  [
    'Prairie Grid',
    '#3a6ea5',
    'M6 6h9v9H6zM17 6h9v9h-9zM6 17h9v9H6zM17 17h9v9h-9z',
    'Embedded Systems Intern',
    'Calgary, AB',
    '$31 per hour',
    'in person',
    52,
    ['C++', 'Python', 'Git'],
  ],
  [
    'Tidewater Labs',
    '#0f8a8a',
    'M5 12c4-5 7 5 11 0s7 5 11 0v5c-4 5-7-5-11 0s-7-5-11 0z',
    'Machine Learning Intern',
    'Montreal, QC',
    '$33 per hour',
    'remote',
    38,
    ['Python', 'Experience with PyTorch', 'SQL'],
  ],
  [
    'Birch & Co',
    '#7a4fb0',
    'M9 5h9a6 6 0 013 11 6 6 0 01-3 11H9z',
    'Business Systems Co-op',
    'London, ON',
    '$24 per hour',
    'hybrid',
    17,
    ['Excel', 'SQL', 'Clear communication'],
  ],
  [
    'Foxglove Games',
    '#b8336a',
    'M7 8l9 5 9-5v9l-9 10-9-10z',
    'Gameplay Programmer Intern',
    'Toronto, ON',
    '$28 per hour',
    'in person',
    60,
    ['C++', 'Git', 'Experience with Unity'],
  ],
  [
    'Glacier Cloud',
    '#2f6fd0',
    'M10 23a6 6 0 010-12 7 7 0 0113 2 5 5 0 010 10z',
    'DevOps Co-op',
    'Ottawa, ON',
    '$32 per hour',
    'remote',
    28,
    ['Linux', 'Python', 'Docker', 'Git'],
  ],
  [
    'Juniper Insurance',
    '#17735f',
    'M16 4l10 4v8c0 6-5 9-10 12-5-3-10-6-10-12V8z',
    'QA Analyst Intern',
    'Toronto, ON',
    '$25 per hour',
    'hybrid',
    33,
    ['Unit testing', 'SQL', 'Java'],
  ],
  [
    'Kestrel Air',
    '#5661b3',
    'M4 17l24-9-9 20-4-8z',
    'Data Engineering Co-op',
    'Montreal, QC',
    '$30 per hour',
    'in person',
    41,
    ['Python', 'PostgreSQL', 'Experience with Spark'],
  ],
  [
    'Saltbox Media',
    '#c0504d',
    'M8 7h16v18H8zM12 11v10l8-5z',
    'Backend Developer Intern',
    'Toronto, ON',
    '$27 per hour',
    'remote',
    22,
    ['Python', 'Flask', 'PostgreSQL'],
  ],
];
const post = ([c, , , title, , pay, work, left, asks]: (typeof JOBS)[number]) =>
  `About ${c}\nWe are a small Canadian team, and students work on the same things we do.\n\nWhat you will do\n• Help the team build, test and improve what our customers use every day\n• Show what you made at the end of each month\n\nRequirements\n• Currently enrolled in a computer science degree or a related field\n${asks.map((a) => `• ${a}`).join('\n')}\n\nPay is ${pay}. This is a 4-month co-op starting May 2027.\nThis is ${work === 'remote' ? 'a fully remote' : work === 'hybrid' ? 'a hybrid' : 'an in person'} position.\nApplication deadline: ${long(left)}\nPlease submit your resume and cover letter as a ${title}.`;
const ended: (() => unknown)[] = [],
  t = {
    after: (f: () => unknown) => {
      ended.push(f);
    },
  } as unknown as TestContext;
const s = await site(t, {}, 0),
  browser: Browser = await launch();
try {
  await takeScan(
    s.db,
    LIST,
    JOBS.map(([company, , , title, place], i) =>
      listing(i + 1, { company, title, locations: [place], postedAt: Date.now() - (i % 9) * DAY }),
    ),
    new Date(),
  );
  const paint = await browser.newPage({ viewport: { width: 128, height: 128 } });
  for (const [i, j] of JOBS.entries()) {
    await paint.setContent(
      `<style>body{margin:0}</style><svg width="128" height="128" viewBox="0 0 32 32"><rect width="32" height="32" fill="${j[1]}"/><path d="${j[2]}" fill="#fff" fill-rule="evenodd"/></svg>`,
    );
    const png = await paint.screenshot();
    writeFileSync(join(s.logos, `invented-${i}.png`), png);
    await s.db.q('UPDATE companies SET logo = $1, hue = $2 WHERE name = $3', [`invented-${i}.png`, hueOf(png), j[0]]);
    const [row] = await s.db.q<{ id: number }>('SELECT id FROM jobs WHERE company = $1', [j[0]]);
    await takeDetail(s.db, row!.id, post(j), new Date());
  }
  const idOf = async (c: string) =>
      (await s.db.q<{ id: number }>('SELECT id FROM jobs WHERE company = $1', [c]))[0]!.id,
    maple = await idOf('Maple Robotics');
  const context = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 1.5 }),
    p = await context.newPage();
  p.setDefaultTimeout(15_000);
  await s.signUp(p, 'sam');
  const [u] = await s.db.q<{ id: string }>('SELECT id FROM users');
  await s.db.as(u!.id, async (q) => {
    await q('INSERT INTO profiles (user_id, profile) VALUES ($1, $2)', [u!.id, JSON.stringify(SAM)]);
    await q('INSERT INTO setups (user_id, setup) VALUES ($1, $2)', [
      u!.id,
      JSON.stringify({ ...NOTHING_SAID, year: 2, graduates: '2029-04', coop: true, status: 'citizen' }),
    ]);
    for (const [c, stage, applied, next, on] of [
      ['Cedar Bank', 'interview', -16, 'Phone interview', 2],
      ['Glacier Cloud', 'applied', -18, '', null],
      ['Saltbox Media', 'test', -8, 'Online test', 4],
      ['Kestrel Air', 'applied', -3, '', null],
      ['Harbour Foods', 'saved', null, '', null],
      ['Birch & Co', 'saved', null, '', null],
      ['Juniper Insurance', 'offer', -30, 'Reply to the offer', 6],
      ['Foxglove Games', 'closed', -40, '', null],
    ] as const)
      await q(
        'INSERT INTO applications (user_id, job_id, stage, applied_on, next_step, next_on) VALUES ($1, $2, $3, $4, $5, $6)',
        [
          u!.id,
          await (async () => (await q<{ id: number }>('SELECT id FROM jobs WHERE company = $1', [c]))[0]!.id)(),
          stage,
          applied === null ? null : date(applied),
          next,
          on === null ? null : date(on),
        ],
      );
  });
  s.model.answers = {
    resume: {
      summary: '',
      skills: SAM.skills,
      projects: [
        {
          id: 'p1',
          bullets: [
            { text: 'Built a Python and Flask web app that shows live bus times for 3 routes', sources: ['f1'] },
            { text: 'Stored trip history in PostgreSQL and wrote unit tests for the parser', sources: ['f2'] },
          ],
        },
      ],
      experience: [
        {
          id: 'e1',
          bullets: [
            { text: 'Tracked weekly stock counts in Excel', sources: ['f4'] },
            { text: SAM.experience[0]!.bullets[0]!.text, sources: ['f3'] },
          ],
        },
      ],
    },
    letter: {
      paragraphs: [
        {
          sentences: [
            {
              text: 'I would like to apply for the Robotics Software Co-op at Maple Robotics.',
              about: 'them',
              sources: [],
            },
            {
              text: 'I built a web app in Python and Flask that shows live bus times for 3 routes.',
              about: 'me',
              sources: ['f1'],
            },
          ],
        },
        {
          sentences: [
            {
              text: 'For the Bus Tracker project, I stored trip history in PostgreSQL and wrote unit tests for the parser.',
              about: 'me',
              sources: ['f2', 'p1'],
            },
            { text: 'At Corner Grocer, I tracked weekly stock counts in Excel.', about: 'me', sources: ['f4', 'e1'] },
          ],
        },
        {
          sentences: [
            {
              text: 'As a co-op student, I would like to help your team test what it builds before it reaches a customer.',
              about: 'them',
              sources: [],
            },
          ],
        },
      ],
    },
  };
  const shot = async (page: Page, name: string) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(out, `${name}.png`) });
    console.log(name);
  };
  await p.goto(`${s.url}/jobs/${maple}`);
  await p.getByRole('button', { name: '$28 to $34 an hour' }).click();
  await shot(p, 'jobs');
  await p.goto(`${s.url}/applications`);
  await shot(p, 'applications');
  await p.getByRole('button', { name: 'Board' }).click();
  await shot(p, 'board');
  // A pretend zoom lays out the locked paper preview too narrow, so these two use a window that is really scaled.
  const sharp = await chromium.launch({
      channel: 'chrome',
      args: ['--force-device-scale-factor=1.5', '--window-size=1360,850'],
    }),
    w = await (await sharp.newContext({ viewport: null, storageState: await context.storageState() })).newPage();
  await w.goto(`${s.url}/write/${maple}`);
  await w.getByRole('button', { name: 'Write my resume' }).click();
  await w.getByRole('button', { name: /^Read the new line/ }).click();
  await w.getByRole('button', { name: 'Keep the new line' }).waitFor();
  await shot(w, 'resume');
  await w.goto(`${s.url}/write/${maple}?letter=1`);
  await w.getByRole('button', { name: 'Write my cover letter' }).click();
  await w.getByRole('button', { name: 'Download PDF' }).waitFor();
  await shot(w, 'letter');
  await sharp.close();
  await p.setViewportSize({ width: 1180, height: 760 });
  for (const design of ['timetable', 'evening']) {
    await context.addCookies([{ name: 'design', value: design, url: s.url }]);
    await p.goto(`${s.url}/jobs/${await idOf('Lumen Health')}`);
    await shot(p, design);
  }
  const phone = await browser.newContext({
    viewport: { width: 390, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    storageState: await context.storageState(),
  });
  await phone.addCookies([{ name: 'design', value: 'daylight', url: s.url }]);
  const q = await phone.newPage();
  await q.goto(`${s.url}/jobs?sort=match`);
  await shot(q, 'phone-list');
  await q.goto(`${s.url}/jobs/${await idOf('Tidewater Labs')}`);
  await shot(q, 'phone-job');
  if (s.problems.length) console.log('Problems:', s.problems);
} finally {
  await browser.close();
  for (const f of ended) await f();
}
