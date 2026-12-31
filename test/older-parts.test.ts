// Rules in src/core that nothing in server/ calls today: the older store, its task queue and the search settings.
// They are still in src/, so they stay tested. If those files are deleted, delete this one with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/core/db.ts';
import { RetryLater } from '../src/core/http.ts';
import { lengthFits } from '../src/core/lengths.ts';
import { locationMatches, matchListing } from '../src/core/matching.ts';
import type { Listing, SearchConfig } from '../src/core/types.ts';
import { Permanent, Worker } from '../src/core/worker.ts';

const config: SearchConfig = {
  kinds: ['internship'],
  terms: ['Summer 2027'],
  places: ['Toronto', 'Markham'],
  remoteCountry: 'Canada',
  lengths: [],
  categories: [],
  degrees: ["Bachelor's"],
  titleKeywords: [],
  excludeCompanies: ['BadCo'],
  excludeTitleWords: ['PhD'],
  boards: [],
};
const job = (o: Partial<Listing> = {}): Listing => ({
  source: 't',
  company: 'Acme',
  title: 'Software Intern',
  url: 'https://jobs.lever.co/acme/1',
  locations: ['Toronto, ON, Canada'],
  kind: 'internship',
  terms: ['Summer 2027'],
  degrees: [],
  category: 'Software',
  postedAt: 1,
  ...o,
});

test('only a known mismatch hides a job', () => {
  assert.deepEqual(matchListing(job(), config), { ok: true });
  for (const [change, reason] of [
    [{ company: 'badco' }, 'Excluded company'],
    [{ title: 'PhD Research Intern' }, 'Title contains "PhD"'],
    [{ terms: ['Fall 2026'] }, 'Different term'],
    [{ degrees: ['PhD'] }, 'Different degree level'],
    [{ locations: ['Montreal, QC, Canada'] }, 'Different location'],
    [{ kind: 'full_time' }, 'Different job type'],
  ] as [Partial<Listing>, string][])
    assert.deepEqual(matchListing(job(change), config), { ok: false, reason });
  assert.deepEqual(matchListing(job({ terms: [], locations: [] }), config), { ok: true }, 'unknown data passes');
  assert.deepEqual(matchListing(job({ lengths: [16] }), { ...config, lengths: [4] }), {
    ok: false,
    reason: 'Different work term length',
  });
});
test('places understand provinces, regions and remote', () => {
  const at = (location: string, places: string[], remoteCountry: string | null = null) =>
    locationMatches(location, { places, remoteCountry });

  assert.ok(at('Toronto, ON, Canada', ['Ontario']));
  assert.ok(at('Markham, ON, Canada', ['GTA']));
  assert.ok(at('Mississauga, ON, Canada', ['Greater Toronto Area']));
  assert.ok(at('Remote - CA-ON', [], 'Canada'));
  assert.ok(at('Remote in Canada', ['Toronto'], 'Canada'));
  assert.ok(!at('Remote in USA', ['Toronto'], 'Canada'));
  assert.ok(!at('Ontario, CA, USA', ['Ontario, Canada']), 'Ontario, California is not Ontario, Canada');
  assert.ok(!at('Vancouver, BC, Canada', ['Ontario']));
});
test('a length hides only a job that clearly states another one', () => {
  for (const [lengths, wanted, fits] of [
    [[16], [4], false],
    [[4, 8], [4], true],
    [[], [4], true],
    [[16], [], true],
    [[3], [4], true],
    [[6], [8], true],
  ] as [number[], number[], boolean][])
    assert.equal(lengthFits(lengths, wanted), fits, `${lengths} for ${wanted}`);
});
test('a limit postpones the whole lane without using a try, and failures stop after three', async () => {
  let now = 0,
    limited = true,
    trips = 2;
  const s = new Store(':memory:', () => now),
    ran: string[] = [],
    failed: string[] = [];
  s.enqueue('a', 'web:x', null);
  s.enqueue('b', 'web:x', null);
  s.enqueue('c', 'web:y', null);
  s.enqueue('d', 'web:z', null);
  const w = new Worker(
    s,
    {
      a: async () => {
        if (limited) throw new RetryLater('x', 999.4);
        // Two ordinary failures are allowed, so a limit that used up a try would show here.
        if (trips-- > 0) throw new Error('flaky');
        ran.push('a');
      },
      b: async () => void ran.push('b'),
      c: async () => {
        throw new Error('flaky');
      },
      d: async () => {
        throw new Permanent('no');
      },
    },
    (task) => failed.push(task.kind),
  );

  assert.equal(w.pump(), 3);
  await w.idle();
  assert.equal(w.pump(), 0, 'b waits with its lane');
  limited = false;
  now = 1000;
  for (let i = 0; i < 6; i++) {
    w.pump();
    await w.idle();
    now += 1e6;
  }
  assert.deepEqual(ran.sort(), ['a', 'b']);
  assert.deepEqual(failed, ['d', 'c']);
});
test('a crash returns running work to the queue', () => {
  const s = new Store(':memory:');
  s.enqueue('a', 'l', null);
  assert.ok(s.claim([]));
  assert.equal(s.claim([]), undefined);

  s.recover();

  assert.ok(s.claim([]));
});
test('a Greenhouse job saved under an old key is still recognized, and nothing is lost if it was saved twice', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'workterm-')),
    path = join(dir, 'x.db');
  t.after(() => rmSync(dir, { recursive: true }));
  const greenhouse = (host: string, n: number) => job({ url: `https://${host}.greenhouse.io/acme/jobs/${n}` }),
    oldKey = (host: string, n: number) => `${host}.greenhouse.io/acme/jobs/${n}`;
  let s = new Store(path);
  s.upsertJob(greenhouse('boards', 1), oldKey('boards', 1));
  s.setStatus(1, 'skipped');
  s.upsertJob(greenhouse('boards', 2), oldKey('boards', 2));
  s.upsertJob(greenhouse('job-boards', 2), oldKey('job-boards', 2));
  s.close();

  s = new Store(path);

  assert.equal(s.jobs().length, 3);
  assert.deepEqual(s.upsertJob(greenhouse('job-boards', 1)), { id: 1, isNew: false });
  assert.equal(s.job(1)!.status, 'skipped');
  s.close();
});
