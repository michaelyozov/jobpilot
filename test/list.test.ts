import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { after, arrange, HEAD, jobsIn, ROW, slice, viewOf, type Item } from '../web/src/list.ts';
import type { JobRow } from '../web/src/api.ts';

const NOW = Date.UTC(2026, 11, 30), DAY = 86_400_000;
const job = fc.record({ status: fc.constantFrom('discovered', 'described', 'scored', 'tailored', 'needs_description', 'failed', 'skipped', 'applied', 'closed'), kept: fc.boolean(), score: fc.option(fc.integer({ min: 0, max: 100 })), estimate: fc.option(fc.integer({ min: 0, max: 100 })),
  closesAt: fc.option(fc.integer({ min: NOW - 30 * DAY, max: NOW + 90 * DAY })), step: fc.constantFrom(null, 'add', 'reading', 'make', 'making', 'check', 'open', 'applied'), company: fc.constantFrom('Acme', 'Bolt', 'Çelik') });
const many = fc.array(job, { maxLength: 60 }).map((a) => a.map((x, id) => ({ ...x, id, title: 'Intern', locations: ['Toronto'] }) as unknown as JobRow));

test('every job is listed exactly once, in the view it belongs to', async () => {
  await fc.assert(fc.property(many, (jobs) => {
    const shown = (['new', 'kept', 'skipped'] as const).flatMap((v) => jobsIn(arrange(jobs, v, '', NOW)).map((j) => { assert.equal(viewOf(j), v); return j.id; }));
    assert.deepEqual(shown.sort((a, b) => a - b), jobs.filter((j) => j.status !== 'applied').map((j) => j.id));
  }));
});

test('searching never adds a job and always finds the company', async () => {
  await fc.assert(fc.property(many, (jobs) => {
    const all = jobsIn(arrange(jobs, 'new', '', NOW)), found = jobsIn(arrange(jobs, 'new', 'toronto  ACME', NOW));
    assert.deepEqual(new Set(found), new Set(all.filter((j) => j.company === 'Acme')));
  }));
});

test('whatever the scroll position, everything on screen is drawn and little else', async () => {
  const items = fc.array(fc.boolean(), { minLength: 1, maxLength: 400 }).map((a) => a.map((h) => (h ? { head: 'x', count: 1 } : { job: {} }) as Item));
  await fc.assert(fc.property(items, fc.integer({ min: 0, max: 25_000 }), fc.integer({ min: 100, max: 1500 }), (list, scroll, height) => {
    const tall = (i: number) => list[i]!.head === undefined ? ROW : HEAD, s = slice(list, scroll, height); let y = 0;
    list.forEach((_, i) => { assert.equal(s.topOf(i), y); const visible = y < scroll + height && y + tall(i) > scroll; if (visible) assert.ok(i >= s.from && i < s.to); y += tall(i); });
    assert.equal(s.total, y); assert.ok(s.to - s.from <= height / HEAD + 16);
  }));
});

test('a job already rated as weak is not pushed to the top because it closes soon', () => {
  const j = (id: number, score: number | null) => ({ id, score, estimate: null, status: 'scored', kept: false, closesAt: NOW + DAY, step: 'make', company: 'A', title: 'x', locations: [] }) as unknown as JobRow;
  assert.deepEqual(arrange([j(1, 20), j(2, 80), j(3, null)], 'new', '', NOW).map((x) => x.head ?? x.job!.id), ['Closing soon', 2, 3, 'Weak matches', 1]);
});

test('after a job leaves, the next one down takes its place, or the one above at the end', () => {
  const l = [1, 2, 3].map((id) => ({ id }) as JobRow);
  assert.deepEqual([after(l, 1), after(l, 2), after(l, 3), after([l[0]!], 1)], [2, 3, 2, undefined]);
});
