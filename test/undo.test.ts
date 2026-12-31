import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from '../src/core/app.ts';
import { Store } from '../src/core/db.ts';
import { closesIn } from '../src/core/closes.ts';
import { describeHandler } from '../src/core/discovery.ts';
import { HumanOnly } from '../src/core/http.ts';
import { nextStep } from '../src/core/steps.ts';
import { looksLikeJob } from '../src/core/paste.ts';
import { plain } from '../src/core/plain.ts';
import type { HttpClient, JobStatus, Listing } from '../src/core/types.ts';

const listing = (n: number): Listing => ({ source: 't', company: `Company ${n}`, title: 'Software Intern', url: `https://jobs.lever.co/acme/${n}`, locations: ['Toronto, ON'], kind: 'internship', terms: [], degrees: [], category: null, postedAt: n });
const make = (generate: any = async () => { throw new Error('no model'); }) => new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [], model: { generate } });
/** Everything the user can see or lose. */
const seen = (app: App) => JSON.stringify([app.store.db.prepare('SELECT id,status,status_reason,applied_at,kept,checked_at,description,score FROM jobs ORDER BY id').all(),
  ...['applications', 'stage_events', 'reminders', 'suggestions'].map((t) => app.store.db.prepare(`SELECT * FROM ${t} ORDER BY 1`).all())]);

test('undo returns exactly the earlier state, for any sequence of actions', async () => {
  const action = fc.record({ job: fc.integer({ min: 1, max: 3 }), do: fc.constantFrom('skip', 'keep', 'unkeep', 'applied', 'restore', 'interview', 'rejected', 'describe') });
  await fc.assert(fc.property(fc.array(action, { minLength: 1, maxLength: 12 }), (actions) => {
    const app = make(); for (const n of [1, 2, 3]) { app.store.upsertJob(listing(n)); app.store.setStatus(n, 'needs_description', 'Only people can read it'); }
    const before: string[] = [], undos: number[] = [];

    for (const a of actions) {
      const was = seen(app);
      try {
        undos.push(a.do === 'interview' || a.do === 'rejected' ? app.act(a.job, () => app.tracker.setStage(a.job, a.do as 'interview')) : a.do === 'describe' ? app.describe(a.job, 'x'.repeat(80)) : app.decide(a.job, a.do as 'skip'));
        before.push(was);
      } catch { assert.equal(seen(app), was, 'an action that is refused changes nothing'); }
    }

    while (undos.length) { app.undo(undos.pop()!); assert.equal(seen(app), before.pop()); }
    app.store.close();
  }), { numRuns: 60 });
});

test('only the last 20 actions can be undone, and each only once', () => {
  const app = make(); app.store.upsertJob(listing(1)); app.store.setStatus(1, 'needs_description');
  const ids = Array.from({ length: 21 }, (_, i) => app.decide(1, i % 2 ? 'unkeep' : 'keep'));

  assert.throws(() => app.undo(ids[0]!), /undone/);
  app.undo(ids[20]!);
  assert.throws(() => app.undo(ids[20]!), /undone/);
});

test('undoing a skip restarts work that was dropped in the meantime', async () => {
  const app = make(); app.store.set('profile', { contact: { name: 'Sam' } }); app.store.upsertJob({ ...listing(1), description: 'words' });
  app.store.setStatus(1, 'described'); app.store.enqueue('score', 'model', 1);
  const undo = app.decide(1, 'skip'); app.worker.pump(); await app.worker.idle();
  assert.equal(app.store.pending().length, 0, 'the skipped job was not scored');

  app.undo(undo);

  assert.equal(app.store.job(1)!.status, 'described'); assert.deepEqual(app.store.pending().map((p) => p.kind), ['score']);
});

test('a job skipped while its page is being read stays skipped', async () => {
  const store = new Store(':memory:'); store.upsertJob(listing(1)); store.enqueue('describe', 'web:lever', 1); const task = store.claim([])!;
  const http = { json: async () => { store.setStatus(1, 'skipped'); return { text: 'Intern', descriptionPlain: 'A long enough description of the job for a student.' }; } } as unknown as HttpClient;

  await describeHandler(store, http)(task).catch(() => {});

  assert.equal(store.job(1)!.status, 'skipped');
});

test('a site refusing apps does not bring back skipped jobs waiting for the same site', async () => {
  const store = new Store(':memory:'); for (const n of [1, 2]) { store.upsertJob(listing(n)); store.enqueue('describe', 'web:lever', n); }
  const task = store.claim([])!; store.setStatus(2, 'skipped');
  await describeHandler(store, { json: async () => { throw new HumanOnly('People only'); } } as unknown as HttpClient)(task);
  assert.deepEqual([store.job(1)!.status, store.job(2)!.status], ['needs_description', 'skipped']);
});

for (const [from, want] of [['applied', 'applied'], ['skipped', 'skipped'], ['described', 'failed']] as [JobStatus, JobStatus][]) test(`work that fails late leaves ${from === 'described' ? 'a waiting job marked as a problem' : `an ${from} job alone`}`, async () => {
  const app = make(); app.store.set('profile', { contact: { name: 'Sam' } }); app.store.upsertJob({ ...listing(1), description: 'words' }); app.store.setStatus(1, 'described');
  app.store.enqueue('score', 'model', 1); app.store.db.exec('UPDATE tasks SET attempts=2');
  app.model = { generate: async () => { app.store.setStatus(1, from); throw new Error('Claude: overloaded'); } };

  app.worker.pump(); await app.worker.idle();

  assert.equal(app.store.job(1)!.status, want);
});

test('a resume that could not be made does not hide that the job was rated', async () => {
  const app = make(); app.store.set('profile', { contact: { name: 'Sam' }, summary: '', education: [], skills: [], projects: [], experience: [] }); app.store.upsertJob({ ...listing(1), description: 'words' });
  app.store.db.exec(`UPDATE jobs SET status='scored', score=88, assessment='{"score":88,"reasons":[],"gaps":[],"keywords":[]}'`); app.store.enqueue('tailor', 'tailor', 1); app.store.db.exec('UPDATE tasks SET attempts=2');

  app.worker.pump(); await app.worker.idle();

  assert.equal(app.store.job(1)!.status, 'scored'); assert.match(app.store.job(1)!.statusReason!, /resume/i);
});

test('each job has one clear next step', () => {
  const at = (o: object) => nextStep({ status: 'scored', described: true, resumeAt: null, checkedAt: null, working: null, filled: false, ...o });
  assert.equal(at({ status: 'needs_description', described: false }), 'add');
  assert.equal(at({ status: 'discovered', described: false, working: 'describe' }), 'reading');
  assert.equal(at({}), 'make');
  assert.equal(at({ working: 'tailor' }), 'making');
  assert.equal(at({ status: 'tailored', resumeAt: 5 }), 'check');
  assert.equal(at({ status: 'tailored', resumeAt: 5, checkedAt: 4 }), 'check', 'a resume made again must be read again');
  assert.equal(at({ status: 'tailored', resumeAt: 5, checkedAt: 5 }), 'open');
  assert.equal(at({ status: 'tailored', resumeAt: 5, checkedAt: 5, filled: true }), 'applied');
  assert.equal(at({ status: 'failed', described: false }), 'add');
  for (const status of ['applied', 'skipped', 'closed']) assert.equal(at({ status }), null);
});

test('a closing date is read only when the post states it clearly', () => {
  const day = (t: string) => { const d = closesIn(t); return d && new Date(d).toLocaleDateString('en-CA'); };
  assert.equal(day('Application Deadline: 01/15/2027 There is no better way'), '2027-01-15');
  assert.equal(day('Job Posting Close Date: 01/15/2027'), '2027-01-15');
  assert.equal(day('Applications are open until January 31, 2027, and we review them'), '2027-01-31');
  assert.equal(day('Closing date: 2027-02-03'), '2027-02-03');
  assert.equal(day('Apply by 5 February 2027.'), '2027-02-05');
  assert.equal(day('Application deadline: Monday, January 18, 2027'), '2027-01-18');
  assert.equal(day('Application Deadline: 02/03/2027'), null, 'February 3 or March 2: it does not say');
  assert.equal(day('Start date: May 3, 2027'), null);
  assert.equal(day('Deadline-driven team. Founded June 1, 2010'), null);
  assert.equal(day('Deadline: February 31, 2027'), null);
});

test('text pasted for the wrong job is noticed', () => {
  const job = { company: 'Royal Bank of Canada', title: 'Developer Co-op - Software Developer' };
  assert.ok(looksLikeJob('At RBC, Royal Bank of Canada, you will write code every day.', job));
  assert.ok(looksLikeJob('We want a Software Developer who enjoys hard problems.', job));
  assert.ok(!looksLikeJob('Milk, eggs, bread and a new toothbrush. Call the dentist on Monday.', job));
});

test('errors are written for a student, not a programmer', () => {
  for (const raw of ['HTTP 404 from boards-api.greenhouse.io', 'fetch failed', 'getaddrinfo ENOTFOUND x', 'Claude: {"type":"overloaded_error"}', 'Claude returned no usable answer. Error: spawn EPIPE', 'The operation was aborted due to timeout', 'HTTP 500 from jobs.example.com'])
    assert.doesNotMatch(plain(raw), /HTTP|ENOTFOUND|EPIPE|fetch|aborted|_error|api\./, raw);
  assert.equal(plain('This site only lets people read its job pages, not apps'), 'This site only lets people read its job pages, not apps.');
});

test('guesses and logos start right after looking for jobs, all of them, without waiting behind ratings', async () => {
  let rating = 0; const guessed: number[] = [], many = Array.from({ length: 130 }, (_, i) => listing(i + 1));
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [{ id: 't', async *list() { yield* many; } }],
    model: { generate: async (r: any) => { if ('score' in r.schema.properties) { rating++; await new Promise(() => {}); } const ids = [...r.prompt.matchAll(/"id":(\d+)/g)].map((m: any) => Number(m[1])); guessed.push(ids.length); return { jobs: ids.map((id) => ({ id, score: 50 })) } as any; } } });
  app.store.set('profile', { contact: { name: 'Sam' }, summary: '', education: [], skills: [], projects: [], experience: [] });
  app.store.upsertJob({ ...listing(999), description: 'words' }); app.store.setStatus(1, 'described'); app.store.enqueue('score', 'model', 1);
  await app.scan(); app.store.db.exec("DELETE FROM tasks WHERE kind='describe'; UPDATE jobs SET status='needs_description' WHERE id>1"); app.tick();
  assert.ok(app.store.pending().some((p) => p.kind === 'estimate'));
  app.worker.pump(); for (let i = 0; i < 100 && app.store.rows().some((r) => r.id > 1 && r.estimate === null); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(rating, 1, 'a slow rating is still going'); assert.deepEqual(guessed, [60, 60, 10]);
});
test('looking for jobs starts the regular work by itself', async () => {
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [{ id: 't', async *list() { yield { ...listing(1), company: 'Stripe', url: 'https://stripe.com/jobs/1' }; } }], model: { generate: async () => ({}) as any } });
  app.store.set('profile', { contact: { name: 'Sam' } }); await app.scan(); assert.ok(app.store.pending().some((p) => p.kind === 'logos'));
});
