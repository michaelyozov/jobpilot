import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from '../src/core/app.ts';
import { normalizeProfile } from '../src/resume/profile.ts';
import type { HttpClient, Listing } from '../src/core/types.ts';

const MIN = 60_000, job = (n: number): Listing => ({ source: 'a', company: `Company${n}.`, title: 'Software Intern', url: `https://jobs.lever.co/acme/${n}`, locations: ['Toronto, ON'], kind: 'internship', terms: [], degrees: [], category: null, postedAt: n, description: 'Java work' });
const resume = (skill = 'Java', phone = '') => normalizeProfile({ contact: { name: 'Sam Lee', email: '', phone, location: '', links: [] }, summary: '', education: [], skills: [{ group: 'Languages', items: [skill] }], projects: [], experience: [] });
/** Rated jobs with these scores, a clock the test moves, and a model that says what it was asked. */
function world(scores: number[], answer: (n: number) => number | Error = () => 50) {
  let t = 1_000_000 * MIN; const asked: number[] = [];
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [], model: { generate: async (r: any) => {
    if (!('score' in r.schema.properties)) return { jobs: [...r.prompt.matchAll(/"id":(\d+)/g)].map((m: any) => ({ id: Number(m[1]), score: 77 })) } as any;
    const n = Number(/Company(\d+)\./.exec(r.prompt)![1]); asked.push(n); const a = answer(n); if (a instanceof Error) throw a; return { score: a, reasons: [r.prompt.includes('Rust') ? 'Rust' : 'Java'], gaps: [], keywords: [] } as any; } } });
  app.store.now = () => t; app.saveProfile(resume());
  scores.forEach((score, i) => { const { id } = app.store.upsertJob(job(i + 1)); app.store.db.prepare(`UPDATE jobs SET score=?, assessment='{"score":0,"reasons":[],"gaps":[],"keywords":[]}' WHERE id=?`).run(score, id); app.store.setStatus(id, 'scored'); });
  const settle = async () => { while (app.worker.pump()) await app.worker.idle(); };
  return { app, asked, settle, wait: async (ms: number) => { t += ms; app.tick(); await settle(); }, score: (n: number) => app.record(n).score };
}

test('a changed resume rates the jobs again, the best ones first', async () => {
  const w = world([40, 90, 65]); w.app.saveProfile(resume('Rust')); await w.wait(3 * MIN);

  assert.deepEqual(w.asked, [2, 3, 1]); assert.deepEqual([1, 2, 3].map(w.score), [50, 50, 50]); assert.deepEqual(w.app.record(2).assessment!.reasons, ['Rust']);
  await w.wait(60 * MIN); assert.equal(w.asked.length, 3, 'once is enough');
});

test('it waits until he stops editing, so ten edits cost one round', async () => {
  const w = world([40, 90]); for (let i = 0; i < 10; i++) { w.app.saveProfile(resume(`Skill ${i}`)); await w.wait(MIN); }
  assert.equal(w.asked.length, 0); await w.wait(2 * MIN); assert.equal(w.asked.length, 2);
});

test('saving the same resume, or only a new phone number, rates nothing', async () => {
  const w = world([40]); w.app.saveProfile(resume()); w.app.saveProfile(resume('Java', '555-0100')); await w.wait(10 * MIN); assert.deepEqual(w.asked, []);
});

test('jobs he skipped, applied to, or that closed are left alone, and a finished resume stays ready', async () => {
  const w = world([80, 80, 80, 80]); w.app.store.setStatus(1, 'skipped'); w.app.store.setStatus(2, 'applied'); w.app.store.setStatus(3, 'closed'); w.app.store.setStatus(4, 'tailored');
  w.app.saveProfile(resume('Rust')); await w.wait(3 * MIN);
  assert.deepEqual(w.asked, [4]); assert.equal(w.app.store.job(4)!.status, 'tailored'); assert.equal(w.score(4), 50);
});

test('a job brought back later is rated with the new resume then', async () => {
  const w = world([80, 70]); w.app.store.setStatus(1, 'skipped'); w.app.saveProfile(resume('Rust')); await w.wait(3 * MIN); assert.deepEqual(w.asked, [2]);
  w.app.decide(1, 'restore'); await w.wait(MIN); assert.deepEqual(w.asked, [2, 1]);
});

test('guesses from titles are made again too', async () => {
  const w = world([]); const { id } = w.app.store.upsertJob({ ...job(1), description: undefined }); w.app.store.setStatus(id, 'needs_description'); await w.wait(MIN); assert.equal(w.app.record(id).estimate, 77);
  w.app.store.db.exec('UPDATE jobs SET estimate=10'); await w.wait(10 * MIN); assert.equal(w.app.record(id).estimate, 10);
  w.app.saveProfile(resume('Rust')); await w.wait(3 * MIN); assert.equal(w.app.record(id).estimate, 77);
});

test('when Claude is unavailable the old ratings stay, it stops asking, and it carries on later', async () => {
  let down = true; const w = world([90, 80, 70, 60], () => down ? new Error('Claude: limit') : 55); w.app.saveProfile(resume('Rust')); await w.wait(3 * MIN);
  for (let i = 0; i < 20; i++) await w.wait(MIN);
  assert.deepEqual([1, 2, 3, 4].map(w.score), [90, 80, 70, 60]); assert.ok(w.asked.length <= 6, `asked ${w.asked.length} times`);
  down = false; await w.wait(61 * MIN); assert.deepEqual([1, 2, 3, 4].map(w.score), [55, 55, 55, 55]);
});

test('one job that can’t be rated keeps its old rating and does not hold up the rest', async () => {
  const w = world([90, 80, 70], (n) => n === 1 ? new Error('Claude returned no usable answer') : 55); w.app.saveProfile(resume('Rust')); await w.wait(3 * MIN);
  assert.deepEqual([1, 2, 3].map(w.score), [90, 55, 55]); const n = w.asked.length; await w.wait(120 * MIN); assert.equal(w.asked.length, n);
});

test('stopping halfway rates only the ones that are left', async () => {
  const w = world([90, 80, 70]); w.app.saveProfile(resume('Rust')); const ask = w.app.model.generate; let n = 0;
  w.app.model = { generate: async (r: any) => { if (++n > 1) { await new Promise(() => {}); } return ask(r); } } as any;
  await Promise.race([w.wait(3 * MIN), new Promise((r) => setTimeout(r, 50))]); assert.deepEqual([1, 2, 3].map(w.score), [50, 80, 70]);
  assert.equal(w.app.toRate(), 2, 'saved as it goes, so a restart knows what is left');
});
