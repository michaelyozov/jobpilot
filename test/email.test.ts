import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from '../src/core/app.ts';
import { PoliteHttp } from '../src/core/http.ts';
import { Store } from '../src/core/db.ts';
import { Tracker, FOLLOW_UP_DAYS, type Application } from '../src/core/tracker.ts';
import { alertSite, jobLink, readAlert } from '../src/email/alerts.ts';
import { companyName, matchApplication, nextStage, replyQueries } from '../src/email/replies.ts';
import { checkLogin, type Header } from '../src/email/mailbox.ts';
import type { HttpClient } from '../src/core/types.ts';
import type { Model } from '../src/core/model.ts';

const DAY = 86_400_000;
const html = `<a href="https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=abc&amp;refId=x"><b>Software Developer Intern</b></a><p>Acme Robotics</p><p>Toronto, ON</p>`;
const model = (answer: unknown): Model => ({ generate: async <T,>() => structuredClone(answer) as T });

test('tracker: stages, history and reminders', () => {
  let t = 1000; const s = new Store(':memory:', () => t), k = new Tracker(s);
  const id = k.add('RBC', 'Developer Intern', ''); k.apply(id);
  assert.equal(k.reminders().length, 1, 'applying twice adds one reminder');
  assert.equal(k.takeDue().length, 0); t += FOLLOW_UP_DAYS * DAY;
  assert.equal(k.takeDue().length, 1); assert.equal(k.takeDue().length, 0, 'announced once');
  k.remind(id, 'Prepare', t + DAY); k.setStage(id, 'interview');
  assert.deepEqual(k.reminders().map((r) => r.text), ['Prepare'], 'a reply ends the automatic follow-up');
  k.setStage(id, 'rejected'); assert.equal(k.reminders().length, 0);
  assert.deepEqual(k.applications()[0]!.history.map((h) => h.stage), ['applied', 'interview', 'rejected']);
});

test('alert links lose tracking, and senders are checked', () => {
  assert.equal(jobLink('https://www.linkedin.com/comm/jobs/view/4012345678/?trk=x'), 'https://www.linkedin.com/jobs/view/4012345678');
  assert.equal(jobLink('https://ca.indeed.com/rc/clk/dl?jk=0123456789abcdef&from=ja'), 'https://ca.indeed.com/viewjob?jk=0123456789abcdef');
  assert.equal(jobLink('https://www.glassdoor.ca/partner/jobListing.htm?pos=1&jobListingId=1009'), 'https://www.glassdoor.ca/job-listing/j?jl=1009');
  assert.equal(jobLink('https://linkedin.com.evil.example/jobs/view/1'), null);
  assert.equal(alertSite('LinkedIn <jobalerts-noreply@linkedin.com>'), 'linkedin');
  assert.equal(alertSite('LinkedIn <x@linkedin.com.evil.example>'), null); assert.equal(alertSite('x@notlinkedin.com'), null);
});

test('jobs that are not in the alert email are dropped', async () => {
  const jobs = [{ title: 'Software Developer Intern', company: 'Acme Robotics', location: 'Toronto, ON', link: 0 }, { title: 'CEO', company: 'Acme Robotics', location: '', link: 0 }, { title: 'Software Developer Intern', company: 'Acme Robotics', location: '', link: 9 }];
  const r = await readAlert(model({ jobs }), 'm', 'linkedin', html, 1);
  assert.equal(r.length, 1); assert.equal(r[0]!.listing.url, 'https://www.linkedin.com/jobs/view/4012345678');
});

test('job boards that forbid bots are never requested', async () => {
  const http = new PoliteHttp({ checkAddress: async () => {}, fetch: (() => assert.fail('must not fetch')) as unknown as typeof fetch });
  for (const u of ['https://www.linkedin.com/jobs/view/1', 'https://ca.indeed.com/viewjob?jk=1', 'https://www.glassdoor.ca/x', 'https://glassdoor.co.uk/x']) await assert.rejects(http.text(u), /does not allow/);
});

test('replies: search scope, matching and stages', () => {
  const app = (o: Partial<Application>): Application => ({ jobId: 1, company: 'RBC', title: 'Data Intern', url: '', stage: 'applied', appliedAt: 10 * DAY, updatedAt: 0, notes: '', history: [], ...o });
  const h: Header = { uid: 1, id: 'a', from: 'RBC Careers <no-reply@myworkday.com>', subject: 'Your application', at: 11 * DAY };
  const two = [app({}), app({ jobId: 2, title: 'Developer Intern', appliedAt: 10.5 * DAY })];
  assert.equal(companyName('Acme "X" Inc.'), 'Acme X');
  assert.match(replyQueries(two)[0]!, /\{from:"RBC" subject:"RBC"\}$/); assert.deepEqual(replyQueries([]), []);
  assert.deepEqual([matchApplication(h, 'About the Data Intern role', two)!.app.jobId, matchApplication(h, '', two)!.sure], [1, false]);
  assert.equal(matchApplication({ ...h, from: 'Shop <a@b.c>', subject: 'Sale' }, 'RBC', two), null);
  assert.equal(matchApplication({ ...h, at: DAY }, '', two), null, 'older than the application');
  assert.equal(nextStage('applied', 'interview'), 'interview'); assert.equal(nextStage('interview', 'assessment'), null); assert.equal(nextStage('offer', 'rejected'), 'rejected'); assert.equal(nextStage('applied', 'received'), null);
});

test('email login refuses anything that could alter the Keychain command', () => {
  assert.equal(checkLogin('a.b@gmail.com', 'abcd efgh ijkl mnop').password, 'abcdefghijklmnop');
  for (const [a, p] of [['a@gmail.com -w x', 'abcdefghijklmnop'], ['a@gmail.com\n', 'abcdefghijklmnop'], ['a@gmail.com', 'my real password']]) assert.throws(() => checkLogin(a, p));
});

test('email check: adds alert jobs, suggests a stage, changes nothing until confirmed, and never repeats', async () => {
  const saved = new Map<string, string>(); let reads = 0, fail = true;
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [],
    secrets: { save: async (l) => { saved.set(l.address, l.password); }, load: async (a) => saved.get(a) ?? null, remove: async (a) => { saved.delete(a); } },
    mail: async () => ({ close: async () => {}, read: async (uid) => { reads++; return uid === 1 ? { text: '', html } : { text: 'We would like to interview you.', html: '' }; },
      find: async (q) => q.startsWith('from:') ? [{ uid: 1, id: 'alert', from: 'x@linkedin.com', subject: 'Jobs', at: Date.now() }] : [{ uid: 2, id: 'reply', from: 'RBC <a@rbc.com>', subject: 'Interview', at: Date.now() }] }),
    model: { generate: async <T,>(r: { schema: any }) => { if ('jobs' in r.schema.properties) return { jobs: [{ title: 'Software Developer Intern', company: 'Acme Robotics', location: 'Toronto, ON', link: 0 }] } as T; if (fail) { fail = false; throw new Error('busy'); } return { kind: 'interview', summary: 'RBC wants to interview you.' } as T; } } });
  const id = app.tracker.add('RBC', 'Data Intern', '');
  await app.connectEmail('a@gmail.com', 'abcdefghijklmnop'); assert.doesNotMatch(JSON.stringify(app.store.db.prepare('SELECT * FROM settings').all()), /abcdefghijklmnop/);
  const first = await app.checkEmail(); assert.equal(first.error, 'busy');
  const second = await app.checkEmail(); assert.deepEqual([second.error, second.updates], [null, 1], 'a failed message is retried');
  assert.equal(app.store.jobs().find((j) => j.company === 'Acme Robotics')!.status, 'needs_description');
  assert.equal(app.tracker.applications()[0]!.stage, 'applied');
  const before = reads; await app.checkEmail(); assert.equal(reads, before);
  app.tracker.resolve(app.tracker.suggestions()[0]!.id, true); assert.equal(app.tracker.applications().find((a) => a.jobId === id)!.stage, 'interview');
});
