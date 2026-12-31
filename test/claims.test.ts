// Invented people. Both rates matter: a checker that rejects everything would be useless.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeProfile, type Draft } from '../src/resume/profile.ts';
import { mentions } from '../src/resume/screening.ts';
import { repair, unsupported, validateDraft } from '../src/resume/validate.ts';
import { takeDetail } from '../server/store.ts';
import { engine, listing } from './engine.ts';

const F = {
  ble: 'Built and tested Python software that connects to BLE sensors.',
  app: 'Built a flashcard app in Java with more than 1,700 lines of code.',
  csv: 'Added CSV import and export.',
  docker: 'Used Docker to deploy project software.',
  crew: 'Led a small crew and completed 40 jobs.',
  shop: 'Served customers and handled cash at a busy store.',
  tutor: 'Tutored first-year students in calculus twice a week.',
  web: 'Helped build a React website for a student club.',
  data: 'Analyzed survey data from 300 students with pandas and wrote a report.',
  fix: 'Fixed bugs and wrote unit tests for a REST API in TypeScript.',
};
const HONEST: [string, string][] = [
  [F.ble, 'Developed and tested Python software for connecting to BLE sensors.'],
  [F.ble, 'Wrote Python code to connect with Bluetooth Low Energy sensors and tested it.'],
  [F.ble, 'Built Python tools that connect to BLE sensors.'],
  [F.app, 'Created a Java flashcard application with over 1,700 lines of code.'],
  [F.app, 'Developed a flashcard app in Java, writing more than 1,700 lines.'],
  [F.csv, 'Implemented CSV import and export features.'],
  [F.csv, 'Built features for importing and exporting CSV data.'],
  [F.docker, 'Deployed project software using Docker.'],
  [F.docker, 'Used Docker for software deployment.'],
  [F.crew, 'Led a small team and finished 40 jobs.'],
  [F.crew, 'Completed 40 jobs while leading a small crew.'],
  [F.shop, 'Handled cash and served customers in a busy store.'],
  [F.tutor, 'Tutored first-year students in calculus twice weekly.'],
  [F.tutor, 'Taught calculus to first-year students twice a week.'],
  [F.web, 'Helped develop a React website for a student club.'],
  [F.web, 'Contributed to building a website in React for a student club.'],
  [F.data, 'Analyzed survey data from 300 students using pandas and wrote a report.'],
  [F.data, 'Used pandas to analyze 300 student surveys and reported on the data.'],
  [F.fix, 'Wrote unit tests and fixed bugs in a TypeScript REST API.'],
  [F.fix, 'Debugged a TypeScript REST API and added unit tests.'],
];
const FALSE: [string, string][] = [
  [F.ble, 'Built Python software used by customers across the company.'],
  [F.ble, 'Built Python software for thousands of BLE sensors.'],
  [F.ble, 'Built reliable, secure Python software for BLE sensors.'],
  [F.ble, 'Built Python software for BLE medical sensors.'],
  [F.ble, 'Built Python machine learning software for BLE sensors.'],
  [F.ble, 'Built Python software for BLE sensors ahead of schedule.'],
  [F.app, 'Built a popular flashcard app in Java.'],
  [F.app, 'Built a flashcard app in Java that students love.'],
  [F.app, 'Launched a flashcard app in Java.'],
  [F.csv, 'Added CSV import and export, saving hours of effort.'],
  [F.csv, 'Added fast CSV import and export with zero errors.'],
  [F.docker, 'Used Docker to deploy software to the cloud.'],
  [F.docker, 'Used Docker to automate weekly deployments.'],
  [F.crew, 'Led a small crew and completed 40 jobs under budget.'],
  [F.crew, 'Hired a small crew and completed 40 jobs.'],
  [F.shop, 'Served customers and doubled sales.'],
  [F.shop, 'Resolved customer complaints and handled cash.'],
  [F.tutor, 'Tutored students in calculus, raising their grades.'],
  [F.web, 'Built a React website for a student club.'],
  [F.web, 'Helped build a React website for a national charity.'],
  [F.data, 'Analyzed survey data and presented to executives.'],
  [F.data, 'Built predictive models from survey data with pandas.'],
  [F.fix, 'Fixed critical security bugs in a REST API in TypeScript.'],
  [F.fix, 'Reached full coverage with unit tests for a REST API in TypeScript.'],
];
test('false claims are caught, and honest rewrites pass', (t) => {
  const missed = FALSE.filter(([f, c]) => !unsupported(c, f).length),
    refused = HONEST.filter(([f, c]) => unsupported(c, f).length);

  t.diagnostic(
    `caught ${FALSE.length - missed.length} of ${FALSE.length} false claims, passed ${HONEST.length - refused.length} of ${HONEST.length} honest rewrites`,
  );
  assert.deepEqual(
    missed.map(([, c]) => c),
    [],
  );
  assert.deepEqual(
    refused.map(([f, c]) => [c, unsupported(c, f)]),
    [],
  );
});
test('invented claims are caught even when they contain no listed word', () => {
  for (const claim of [
    'Doubled the speed of Python software for BLE sensors.',
    'Built Python software with elixir, solidity and prometheus for BLE sensors.',
    'Solely built Python software for BLE sensors, saving the team weeks.',
    'Built Python software with zero downtime.',
  ])
    assert.notDeepEqual(unsupported(claim, F.ble), [], claim);
  assert.deepEqual(unsupported('Tested and built Python software for BLE sensors.', F.ble), []);
});
test('a summary may leave out that one task was shared work, but a line about that task may not', () => {
  assert.deepEqual(unsupported('Built Python software.', `${F.ble}\n${F.web}`, true), []);
  assert.deepEqual(unsupported('Built a React website for a student club.', F.web), [
    'leaves out that you helped rather than did it alone',
  ]);
});
test('the person’s own wording always passes', () => {
  for (const f of Object.values(F)) assert.deepEqual(unsupported(f, f), []);
});
test('short skill names count only when written as the skill', () => {
  for (const [text, term] of [
    ['Python, R, SQL', 'R'],
    ['C/C++ and Java', 'C'],
    ['C, C++', 'C'],
    ['Go, Rust', 'Golang'],
    ['Golang', 'Go'],
    ['Wrote services in Go.', 'go'],
    ['Services written in Go', 'Go'],
  ] as const)
    assert.ok(mentions(text, term), `${text}: ${term}`);
  for (const [text, term] of [
    ['Go to market plan', 'Go'],
    ['I like to go outside', 'Go'],
    ['Ready to go live', 'Golang'],
    ['Wrote C# and C++', 'C'],
    ['Objective-C', 'C'],
    ['Vitamin c', 'C'],
    ['A&R team', 'R'],
    ['Worked in R&D', 'R'],
  ] as const)
    assert.ok(!mentions(text, term), `${text}: ${term}`);
});

const TWO_JOBS = normalizeProfile({
  contact: { name: 'Sam Lee', email: '', phone: '', location: '', links: [] },
  summary: 'Student.',
  education: [],
  skills: [{ group: 'Languages', items: ['Java'] }],
  projects: [],
  experience: [
    { title: 'Intern', org: 'X', dates: '2026', note: '', bullets: ['Built Java apps.'] },
    { title: 'Crew Chief', org: 'Y', dates: '2025', note: '', bullets: ['Led a crew.'] },
  ],
});
test('a job the writer leaves out is noticed, and put back in my own words', () => {
  const draft: Draft = {
    summary: 'Student.',
    skills: TWO_JOBS.skills,
    projects: [],
    experience: [{ id: 'e1', bullets: [{ text: 'Built Java apps.', sources: ['f1'] }] }],
  };

  assert.deepEqual(
    validateDraft(draft, TWO_JOBS).map((i) => i.where),
    ['experience.e2'],
  );
  assert.deepEqual(repair(draft, TWO_JOBS).experience, [
    { id: 'e1', bullets: [{ text: 'Built Java apps.', sources: ['f1'] }] },
    { id: 'e2', bullets: [{ text: 'Led a crew.', sources: ['f2'] }] },
  ]);
});
test('a very short resume can still be made', async (t) => {
  const e = await engine(t),
    al = await e.person('al');
  const profile = normalizeProfile({
    contact: { name: 'Al Wu', email: 'al.wu@example.com', phone: '', location: '', links: [] },
    summary: '',
    education: [],
    skills: [{ group: 'Languages', items: ['Java'] }],
    projects: [{ title: 'App', org: '', dates: '2026', note: '', bullets: ['Built an app.'] }],
    experience: [],
  });
  await e.scan([listing(1)]);
  await takeDetail(e.db, 1, `Requirements\n\n- Java\n\n${'We build useful tools for people. '.repeat(8)}`, e.now());
  assert.equal((await al('PUT', '/profile', { profile, version: 0 })).status, 200);
  e.model.answers.resume = {
    summary: '',
    skills: profile.skills,
    projects: [{ id: 'p1', bullets: [{ text: 'Built an app.', sources: ['f1'] }] }],
    experience: [],
  };

  assert.equal((await al('POST', '/jobs/1/resume')).status, 202);
  await e.desk.idle();

  const { work, resume } = (await al('GET', '/jobs/1/resume')).data;
  assert.deepEqual([work.state, resume.warnings], ['done', []]);
  const pdf = await al('GET', '/jobs/1/resume/pdf');
  assert.equal(pdf.data.subarray(0, 4).toString(), '%PDF');
});
