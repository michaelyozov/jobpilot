import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { App, DEFAULTS } from '../src/core/app.ts';
import { createApi } from '../src/server.ts';
import { normalizeProfile } from '../src/resume/profile.ts';
import type { HttpClient, Listing } from '../src/core/types.ts';

const listing: Listing = { source: 't', company: 'Acme', title: 'Software Intern', url: 'https://jobs.lever.co/acme/1', locations: ['Toronto, ON'], kind: 'internship', terms: ['Summer 2027'], degrees: [], category: 'Software', postedAt: 1, description: 'We need a Java intern to build apps with us this summer in Toronto.' };
const profile = { contact: { name: 'Sam Lee', email: 'sam@example.com', phone: '', location: '', links: [] }, summary: 'Student.', education: [], skills: [{ group: 'Languages', items: ['Java'] }], projects: [{ title: 'App', org: '', dates: '2026', note: '', bullets: ['Built an app in Java.'] }], experience: [] };
const draft = { summary: 'Student.', skills: [{ group: 'Languages', items: ['Java'] }], projects: [{ id: 'p1', bullets: [{ text: 'Built a Java app.', sources: ['f1'] }] }], experience: [] };

async function start() {
  const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http: {} as HttpClient, sources: [{ id: 'fake', async *list() { yield listing; } }],
    model: { generate: async <T,>(r: { schema: any }) => ('score' in r.schema.properties ? { score: 90, reasons: ['Java'], gaps: [], keywords: [{ term: 'Java', required: true }, { term: 'Rust', required: false }] } : draft) as T } });
  const { server, token } = createApi(app); await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const call = (method: string, path: string, data?: unknown, headers: Record<string, string> = { 'x-token': token }) => fetch(`http://127.0.0.1:${port}/api${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
  const drain = async () => { while (app.worker.pump()) await app.worker.idle(); };
  return { app, server, port, token, call, drain };
}

test('listing to tailored PDF to applied, through the API', async (t) => {
  const { app, server, call, drain } = await start(); t.after(() => server.close());
  assert.equal((await call('POST', '/scan')).status, 400, 'needs a profile first');
  assert.equal((await call('PUT', '/profile', profile)).status, 200);
  await app.scan(); await drain();
  const [row] = await (await call('GET', '/jobs')).json() as any[];
  assert.deepEqual([row.status, row.score], ['tailored', 90]);
  const { screening } = app.record(row.id).resume!;
  assert.deepEqual([screening.covered.map((k) => k.term), screening.absent.map((k) => k.term), screening.readable], [['Java'], ['Rust'], true]);
  const pdf = Buffer.from(await (await call('GET', `/jobs/${row.id}/resume.pdf`)).arrayBuffer());
  assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
  await call('POST', `/jobs/${row.id}/status`, { status: 'applied' });
  assert.equal((await call('PUT', '/settings', { ...DEFAULTS, search: { ...DEFAULTS.search, places: ['Paris'] } })).status, 200);
  assert.equal(app.store.job(row.id)!.status, 'applied', 'new filters never touch applied jobs');
});

test('changing filters hides and restores untouched jobs', async (t) => {
  const { app, server } = await start(); t.after(() => server.close());
  const { id } = app.store.upsertJob(listing); app.store.setStatus(id, 'described');
  app.saveSettings({ ...DEFAULTS, search: { ...DEFAULTS.search, places: ['Paris'] } }); assert.equal(app.store.job(id)!.status, 'filtered');
  app.saveSettings(DEFAULTS); assert.equal(app.store.job(id)!.status, 'described');
});

test('other websites cannot use the local API', async (t) => {
  const { server, port, token, call } = await start(); t.after(() => server.close());
  assert.equal((await call('GET', '/state', undefined, {})).status, 401);
  assert.equal((await call('GET', '/state', undefined, { 'x-token': token, origin: 'https://evil.example' })).status, 403);
  const status = await new Promise((r) => request({ port, host: '127.0.0.1', path: '/api/state', headers: { host: 'evil.example', 'x-token': token } }, (x) => { x.resume(); r(x.statusCode); }).end());
  assert.equal(status, 403);
  assert.equal((await fetch(`http://127.0.0.1:${port}/..%2f..%2fpackage.json`)).status, 404);
});

test('the daily limit goes to the best job, not the first one scored', async (t) => {
  const { app, server, drain } = await start(); t.after(() => server.close());
  app.store.set('profile', normalizeProfile(profile));
  app.store.set('settings', { ...DEFAULTS, dailyTailorLimit: 1 });
  const scores: Record<string, number> = { Weaker: 71, Best: 95, Middle: 80 };
  app.model = { generate: async <T,>(r: { schema: any; prompt: string }) => ('score' in r.schema.properties ? { score: scores[Object.keys(scores).find((c) => r.prompt.includes(c))!], reasons: [], gaps: [], keywords: [] } : draft) as T };
  const ids = Object.keys(scores).map((company, i) => {
    const { id } = app.store.upsertJob({ ...listing, company, url: `https://jobs.lever.co/x/${i}` });
    app.store.setStatus(id, 'described'); app.store.enqueue('score', 'model', id); return id;
  });

  await drain();

  assert.deepEqual(ids.map((id) => app.store.job(id)!.status), ['scored', 'tailored', 'scored']);
  app.tick(); await drain();
  assert.equal(app.store.jobs().filter((j) => j.status === 'tailored').length, 1, 'the limit still holds later the same day');
});
