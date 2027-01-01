import test from 'node:test';
import assert from 'node:assert/strict';
import type { JobCard } from '../web/lib/api.ts';
import { opening } from '../web/lib/opening.ts';

const job = (id: number, answer: 'can' | 'check' | 'cannot' | null, more: object = {}) =>
  ({
    id,
    term: null,
    pay: null,
    work: null,
    months: [],
    verdict: answer && { answer, reasons: [] },
    ...more,
  }) as unknown as JobCard;
const ask = { verdict: { answer: 'check', reasons: [{}] } };
test('the first job that opens is one worth reading, and the order is left alone', () => {
  const unread = job(1, 'check'),
    no = job(2, 'cannot');
  assert.equal(opening([unread, no, job(3, 'check', ask), job(4, 'can')])?.id, 3);
  assert.equal(opening([unread, no])?.id, 2, 'a clear no still beats an empty page');
  assert.equal(opening([unread])?.id, 1);
  assert.equal(opening([]), undefined);
  assert.equal(opening([job(1, null), job(2, null, { pay: '$20 an hour' })])?.id, 2, 'a visitor');
  const far = [...Array.from({ length: 8 }, (_, i) => job(i + 1, 'check')), job(9, 'can')];
  assert.equal(opening(far)?.id, 1, 'never one they would have to scroll to');
});
