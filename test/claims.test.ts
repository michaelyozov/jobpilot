// Invented people. Both rates matter: a checker that rejects everything would be useless.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mentions } from '../src/resume/screening.ts';
import { unsupported } from '../src/resume/validate.ts';
import { App } from '../src/core/app.ts';
import { Store } from '../src/core/db.ts';
import { normalizeProfile } from '../src/resume/profile.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HttpClient, Listing } from '../src/core/types.ts';

const F = {
  ble: 'Built and tested Python software that connects to BLE sensors.', app: 'Built a flashcard app in Java with more than 1,700 lines of code.', csv: 'Added CSV import and export.', docker: 'Used Docker to deploy project software.',
  crew: 'Led a small crew and completed 40 jobs.', shop: 'Served customers and handled cash at a busy store.', tutor: 'Tutored first-year students in calculus twice a week.', web: 'Helped build a React website for a student club.', data: 'Analyzed survey data from 300 students with pandas and wrote a report.', fix: 'Fixed bugs and wrote unit tests for a REST API in TypeScript.',
};
const HONEST: [string, string][] = [
  [F.ble, 'Developed and tested Python software for connecting to BLE sensors.'], [F.ble, 'Wrote Python code to connect with Bluetooth Low Energy sensors and tested it.'], [F.ble, 'Built Python tools that connect to BLE sensors.'], [F.app, 'Created a Java flashcard application with over 1,700 lines of code.'], [F.app, 'Developed a flashcard app in Java, writing more than 1,700 lines.'], [F.csv, 'Implemented CSV import and export features.'], [F.csv, 'Built features for importing and exporting CSV data.'],
  [F.docker, 'Deployed project software using Docker.'], [F.docker, 'Used Docker for software deployment.'], [F.crew, 'Led a small team and finished 40 jobs.'], [F.crew, 'Completed 40 jobs while leading a small crew.'], [F.shop, 'Handled cash and served customers in a busy store.'], [F.tutor, 'Tutored first-year students in calculus twice weekly.'], [F.tutor, 'Taught calculus to first-year students twice a week.'], [F.web, 'Helped develop a React website for a student club.'], [F.web, 'Contributed to building a website in React for a student club.'],
  [F.data, 'Analyzed survey data from 300 students using pandas and wrote a report.'], [F.data, 'Used pandas to analyze 300 student surveys and reported on the data.'], [F.fix, 'Wrote unit tests and fixed bugs in a TypeScript REST API.'], [F.fix, 'Debugged a TypeScript REST API and added unit tests.'],
];
const FALSE: [string, string][] = [
  [F.ble, 'Built Python software used by customers across the company.'], [F.ble, 'Built Python software for thousands of BLE sensors.'], [F.ble, 'Built reliable, secure Python software for BLE sensors.'], [F.ble, 'Built Python software for BLE medical sensors.'], [F.ble, 'Built Python machine learning software for BLE sensors.'], [F.ble, 'Built Python software for BLE sensors ahead of schedule.'], [F.app, 'Built a popular flashcard app in Java.'], [F.app, 'Built a flashcard app in Java that students love.'], [F.app, 'Launched a flashcard app in Java.'], [F.csv, 'Added CSV import and export, saving hours of effort.'], [F.csv, 'Added fast CSV import and export with zero errors.'],
  [F.docker, 'Used Docker to deploy software to the cloud.'], [F.docker, 'Used Docker to automate weekly deployments.'], [F.crew, 'Led a small crew and completed 40 jobs under budget.'], [F.crew, 'Hired a small crew and completed 40 jobs.'], [F.shop, 'Served customers and doubled sales.'], [F.shop, 'Resolved customer complaints and handled cash.'], [F.tutor, 'Tutored students in calculus, raising their grades.'], [F.web, 'Built a React website for a student club.'], [F.web, 'Helped build a React website for a national charity.'], [F.data, 'Analyzed survey data and presented to executives.'], [F.data, 'Built predictive models from survey data with pandas.'], [F.fix, 'Fixed critical security bugs in a REST API in TypeScript.'], [F.fix, 'Reached full coverage with unit tests for a REST API in TypeScript.'],
];
test('false claims are caught, and honest rewrites pass', (t) => {
  const missed = FALSE.filter(([f, c]) => !unsupported(c, f).length), refused = HONEST.filter(([f, c]) => unsupported(c, f).length);
  t.diagnostic(`caught ${FALSE.length - missed.length} of ${FALSE.length} false claims, passed ${HONEST.length - refused.length} of ${HONEST.length} honest rewrites`);
  assert.deepEqual(missed.map((x) => x[1]), []); assert.deepEqual(refused.map(([f, c]) => [c, unsupported(c, f)]), []);
});
test('a summary may leave out that one task was shared work', () => assert.deepEqual(unsupported('Built Python software.', `${F.ble}\n${F.web}`, true), []));
test('the user’s own wording always passes', () => { for (const f of Object.values(F)) assert.deepEqual(unsupported(f, f), []); });

test('short skill names count only when written as the skill', () => {
  for (const [text, term] of [['Python, R, SQL', 'R'], ['C/C++ and Java', 'C'], ['C, C++', 'C'], ['Go, Rust', 'Golang'], ['Golang', 'Go'], ['Wrote services in Go.', 'go']]) assert.ok(mentions(text!, term!), `${text}: ${term}`);
  for (const [text, term] of [['Go to market plan', 'Go'], ['Wrote C# and C++', 'C'], ['Vitamin c', 'C'], ['Ready to go live', 'Golang'], ['A&R team', 'R']]) assert.ok(!mentions(text!, term!), `${text}: ${term}`);
});

const at = (url: string): Listing => ({ source: 't', company: 'Acme', title: 'Intern', url, locations: [], kind: 'internship', terms: [], degrees: [], category: null, postedAt: 1 });
test('a Greenhouse job saved under an old key is still recognized, and nothing is lost if it was saved twice', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'jobpilot-')), 'x.db'); let s = new Store(path);
  s.upsertJob(at('https://boards.greenhouse.io/acme/jobs/1'), 'boards.greenhouse.io/acme/jobs/1'); s.setStatus(1, 'skipped');
  s.upsertJob(at('https://boards.greenhouse.io/acme/jobs/2'), 'boards.greenhouse.io/acme/jobs/2'); s.upsertJob(at('https://job-boards.greenhouse.io/acme/jobs/2'), 'job-boards.greenhouse.io/acme/jobs/2'); s.close();
  s = new Store(path); assert.equal(s.jobs().length, 3);
  assert.deepEqual(s.upsertJob(at('https://job-boards.greenhouse.io/acme/jobs/1')), { id: 1, isNew: false }); assert.equal(s.job(1)!.status, 'skipped'); s.close();
});

test('a very short resume can still be made', async () => {
  const p = normalizeProfile({ contact: { name: 'Al Wu', email: 'a@b.ca', phone: '', location: '', links: [] }, summary: '', education: [], skills: [{ group: 'Languages', items: ['Java'] }], projects: [{ title: 'App', org: '', dates: '2026', note: '', bullets: ['Built an app.'] }], experience: [] });
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [], model: { generate: async () => ({ summary: '', skills: p.skills, projects: [{ id: 'p1', bullets: [{ text: 'Built an app.', sources: ['f1'] }] }], experience: [] }) as any } });
  app.store.set('profile', p); app.store.upsertJob({ ...at('https://jobs.lever.co/a/1'), description: 'words' }); app.store.setStatus(1, 'described'); app.store.enqueue('tailor', 'tailor', 1);
  while (app.worker.pump()) await app.worker.idle(); assert.equal(app.store.job(1)!.status, 'tailored', app.store.job(1)!.statusReason ?? '');
});
