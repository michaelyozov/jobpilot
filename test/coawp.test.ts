import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCoawp } from '../src/sources/listings/coawp.ts';
import { lengthFits, lengthsIn } from '../src/core/lengths.ts';
import { matchListing, postingId } from '../src/core/matching.ts';
import { Store } from '../src/core/db.ts';
import { scan } from '../src/core/discovery.ts';
import { DEFAULTS } from '../src/core/app.ts';
import type { HttpClient, Listing } from '../src/core/types.ts';

/** Four listings saved from coawp.com on 30 December 2026, CC BY 4.0. */
const saved = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/coawp.json'), 'utf8'));
const job = (o: Partial<Listing>): Listing => ({ source: 't', company: 'Acme', title: 'Developer Intern', url: 'https://jobs.lever.co/acme/1', locations: ['Toronto, ON'], kind: 'internship', terms: [], degrees: [], category: null, postedAt: null, ...o });

test('reads the saved Canadian list', () => {
  const jobs = parseCoawp(saved), first = jobs.find((j) => j.company === 'Celestica')!;

  assert.equal(jobs.length, 4);
  assert.deepEqual([first.terms, first.lengths, first.locations, first.kind, first.postedAt], [['Summer 2027'], [16], ['Toronto, ON'], 'internship', Date.UTC(2026, 11, 29)]);
  assert.ok(jobs.some((j) => j.locations.includes('Remote in Canada')));
});

test('an empty list is fine, a changed one is reported, and one bad row is skipped', () => {
  assert.deepEqual(parseCoawp([]), []);
  assert.throws(() => parseCoawp({ jobs: [] }), /changed format/);
  assert.throws(() => parseCoawp([{ employer: 'X', role: 'Y' }]), /changed format/);
  assert.equal(parseCoawp([...saved, null, { company: 'X', title: 'Y', apply_url: 'javascript:alert(1)' }, { company: 'X' }]).length, 4);
});

test('a broken list does not stop the other sources', async () => {
  const store = new Store(':memory:');
  const broken = { id: 'coawp', async *list(): AsyncIterable<Listing> { yield* parseCoawp('<html>'); } };
  const fine = { id: 'fine', async *list() { yield job({}); } };

  const r = await scan(store, {} as HttpClient, [broken, fine], { ...DEFAULTS.search });

  assert.deepEqual([r.added, r.errors], [1, ['Couldn’t read the coawp.com job list. The list changed format. Jobs you already have are fine.']]);
});

test('work term length hides only a job that clearly states another length', () => {
  assert.deepEqual([lengthFits([16], [4]), lengthFits([4, 8], [4]), lengthFits([], [4]), lengthFits([16], []), lengthFits([3], [4]), lengthFits([6], [8])], [false, true, true, true, true, true]);
  assert.deepEqual(lengthsIn('Technology Intern Summer 2027 (12-16 Months)'), [12, 16]);
  assert.deepEqual(lengthsIn('Developer - May 2027 - 4 or 8 month co-op'), [4, 8]);
  assert.deepEqual(lengthsIn('Software Intern, Summer 2027'), []);
  assert.deepEqual(matchListing(job({ lengths: [16] }), { ...DEFAULTS.search, lengths: [4] }), { ok: false, reason: 'Different work term length' });
});

test('the same requisition is one posting, and different requisitions never merge', () => {
  const w = (s: string) => postingId(`https://rbc.wd3.myworkdayjobs.com/${s}`);
  assert.equal(w('Site/job/T/Dev_R-0000123456-1'), w('en-US/Other/job/T/Dev_R-0000123456/apply'));
  assert.notEqual(w('Site/job/T/Dev_R-0000123456'), w('Site/job/T/Dev_R-0000123457'));
  assert.notEqual(postingId('https://bmo.wd3.myworkdayjobs.com/S/job/T/Dev_R123'), w('S/job/T/Dev_R123'));
  assert.equal(postingId('https://boards.greenhouse.io/acme/jobs/9'), postingId('https://boards.greenhouse.io/embed/job_app?for=acme&token=9'));
  assert.equal(postingId('https://example.com/careers'), null);
});

test('two sources listing one job save it once and keep what each knows', async () => {
  const store = new Store(':memory:');
  const a = { id: 'a', async *list() { yield job({ url: 'https://x.wd3.myworkdayjobs.com/S/job/T/Dev_R123', terms: ['Summer 2027'], category: 'Software' }); } };
  const b = { id: 'b', async *list() { yield job({ url: 'https://x.wd3.myworkdayjobs.com/en-US/S/job/T/Dev_R123-1', terms: [], lengths: [4] }); } };

  await scan(store, {} as HttpClient, [a, b], DEFAULTS.search);

  assert.deepEqual(store.jobs().map((j) => [j.terms, j.lengths, j.category]), [[['Summer 2027'], [4], 'Software']]);
});
