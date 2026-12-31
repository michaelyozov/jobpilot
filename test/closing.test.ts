import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App, DEFAULTS } from '../src/core/app.ts';
import { Store } from '../src/core/db.ts';
import { scan } from '../src/core/discovery.ts';
import { PoliteHttp } from '../src/core/http.ts';
import type { HttpClient, JobStatus, Listing, ListingSource } from '../src/core/types.ts';

const HOUR = 3_600_000, http = {} as HttpClient, any = DEFAULTS.search;
const job = (n: number, o: Partial<Listing> = {}): Listing => ({ source: 'a', company: `Company ${n}`, title: 'Software Intern', url: `https://jobs.lever.co/acme/${n}`, locations: ['Toronto, ON'], kind: 'internship', terms: [], degrees: [], category: null, postedAt: n, ...o });
/** A list whose contents, or failure, the test changes between scans. */
const source = (id: string, now: () => Listing[] | Error): ListingSource => ({ id, async *list() { const l = now(); if (l instanceof Error) throw l; yield* l; } });
function world() {
  let t = 1_000 * HOUR, a: Listing[] | Error = [], b: Listing[] | Error = []; const store = new Store(':memory:', () => t);
  return { store, a: (x: typeof a) => { a = x; }, b: (x: typeof b) => { b = x; }, status: (id: number) => store.job(id)!.status,
    look: async (later = HOUR) => { t += later; return scan(store, http, [source('a', () => a), source('b', () => b)], any); } };
}

test('a job closes after two complete looks without it, not one', async () => {
  const w = world(); w.a([job(1), job(2)]); await w.look();

  w.a([job(2)]); await w.look(); assert.equal(w.status(1), 'discovered', 'one miss could be a mistake');
  await w.look();

  assert.equal(w.status(1), 'closed'); assert.match(w.store.job(1)!.statusReason!, /no longer listed/i); assert.equal(w.status(2), 'discovered');
});

test('a list that fails, or comes back empty, closes nothing', async () => {
  const w = world(); w.a([job(1), job(2)]); await w.look();

  for (const bad of [new Error('HTTP 500 from x.com'), []]) { w.a(bad); for (let i = 0; i < 4; i++) await w.look(); }

  assert.deepEqual([w.status(1), w.status(2)], ['discovered', 'discovered']);
});

test('a list that breaks halfway does not count as a complete look', async () => {
  const store = new Store(':memory:', () => t); let t = 0, broken = false;
  const s: ListingSource = { id: 'a', async *list() { yield job(1); if (broken) throw new Error('connection lost'); yield job(2); } };
  await scan(store, http, [s], any); broken = true;
  for (let i = 0; i < 4; i++) { t += HOUR; await scan(store, http, [s], any); }
  assert.equal(store.job(2)!.status, 'discovered');
});

test('a job found in the list again starts over', async () => {
  const w = world(); w.a([job(1), job(2)]); await w.look();
  w.a([job(2)]); await w.look(); w.a([job(1), job(2)]); await w.look(); w.a([job(2)]); await w.look();
  assert.equal(w.status(1), 'discovered', 'two misses, but not in a row');
});

test('a job in two lists stays open while either one still has it', async () => {
  const w = world(); w.a([job(1), job(2)]); w.b([job(1), job(3)]); await w.look();
  w.a([job(2)]); for (let i = 0; i < 3; i++) await w.look();
  assert.equal(w.status(1), 'discovered');
  w.b([job(3)]); await w.look(); await w.look();
  assert.equal(w.status(1), 'closed');
});

test('looking twice within minutes counts as one look', async () => {
  const w = world(); w.a([job(1), job(2)]); await w.look();
  w.a([job(2)]); await w.look(); await w.look(60_000); await w.look(60_000); assert.equal(w.status(1), 'discovered');
  await w.look(); assert.equal(w.status(1), 'closed');
});

test('closing never touches what he decided, and jobs he added himself', async () => {
  const w = world(); w.a([1, 2, 3, 9].map((n) => job(n))); await w.look();
  w.store.setStatus(1, 'applied'); w.store.setStatus(2, 'skipped'); w.store.setStatus(3, 'filtered', 'Different place');
  const own = w.store.upsertJob(job(50, { source: 'manual' })).id;
  w.a([job(9)]); for (let i = 0; i < 3; i++) await w.look();
  assert.deepEqual([1, 2, 3, own].map(w.status), ['applied', 'skipped', 'filtered', 'discovered'] satisfies JobStatus[]);
});

test('a closed job that is listed again opens again, but one whose page is gone stays closed', async () => {
  const w = world(); w.a([job(1), job(2), job(3)]); await w.look(); w.store.setStatus(3, 'closed', 'Posting is no longer available');
  w.store.setDescription(1, 'words'); w.store.setStatus(1, 'described');
  w.a([job(2), job(3)]); await w.look(); await w.look(); assert.equal(w.status(1), 'closed');
  w.a([job(1), job(2), job(3)]); await w.look();
  assert.deepEqual([w.status(1), w.status(3)], ['described', 'closed']);
});

test('a closed job he brings back is not closed again an hour later', async () => {
  const w = world(); w.a([job(1), job(2)]); await w.look(); w.a([job(2)]); await w.look(); await w.look();
  w.store.setStatus(1, 'described'); await w.look(); await w.look();
  assert.equal(w.status(1), 'described');
});

test('one company page that fails or goes quiet does not close jobs from the others', async () => {
  const store = new Store(':memory:', () => t); let t = 0, boards: Record<string, Listing[] | null> = { acme: [job(1), job(2)], bolt: [job(3)] };
  const s: ListingSource = { id: 'boards', async *list(_h, _c, report) { for (const [name, l] of Object.entries(boards)) { if (!l) { report!(`Couldn’t read ${name}`); continue; } for (const x of l) yield { ...x, scope: `lever:${name}` }; } } };
  await scan(store, http, [s], any); boards = { acme: [job(2)], bolt: null };
  for (let i = 0; i < 2; i++) { t += HOUR; await scan(store, http, [s], any); }
  assert.deepEqual([1, 2, 3].map((n) => store.job(n)!.status), ['closed', 'discovered', 'discovered']);
});

test('it looks every hour while open, not sooner', async () => {
  let looks = 0, t = 1_000 * HOUR; const app = new App({ dir: mkdtempSync(join(tmpdir(), 'jobpilot-')), dbPath: ':memory:', http, sources: [{ id: 'a', async *list() { looks++; } }], model: { generate: async () => ({}) as any } });
  app.store.now = () => t; app.store.set('profile', { contact: { name: 'Sam' } }); await app.scan(); assert.equal(looks, 1);
  t += 59 * 60_000; app.tick(); assert.equal(app.scanning, false);
  t += 2 * 60_000; app.tick(); assert.equal(app.scanning, true); await app.scan(); assert.equal(looks, 2);
});

test('a list that has not changed is not downloaded again', async () => {
  let t = 0; const sent: (string | null)[] = [];
  const web = new PoliteHttp({ now: () => t, sleep: async (ms) => { t += ms; }, checkAddress: async () => {}, fetch: (async (_: URL, o: RequestInit) => { const tag = new Headers(o.headers).get('if-none-match'); sent.push(tag); return tag === '"v1"' ? new Response(null, { status: 304 }) : new Response('[1]', { headers: { etag: '"v1"' } }); }) as unknown as typeof fetch });
  assert.deepEqual(await web.json('https://x.example/list.json', true), [1]); t += HOUR;
  // Many other pages are read in between.
  for (let i = 0; i < 60; i++) await web.text(`https://y.example/${i}`);
  assert.deepEqual(await web.json('https://x.example/list.json', true), [1]);
  assert.equal(sent.at(-1), '"v1"'); assert.equal(sent.filter((x) => x === '"v1"').length, 1);
});

test('one broken link in a list does not lose the look', async () => {
  const w = world(); w.a([job(1), job(2)]); await w.look();
  w.a([job(2), job(7, { kind: 'full_time', url: 'https://jobs.lever.co/%E0%A4%A' })]); await w.look(); await w.look();
  assert.equal(w.status(1), 'closed');
});
