import test from 'node:test';
import assert from 'node:assert/strict';
import { toCheck } from '../web/lib/checks.ts';

test('a note says what to check, without scraps of the sentence', () => {
  const study = (text: string, ...check: string[]) => toCheck({ text, kind: 'study', check });
  const field = 'if your degree counts as a related field';
  assert.deepEqual(
    study('Enrolled in a diploma with a focus on Business or similar.', field, 'diploma with a focus on'),
    [field],
  );
  assert.deepEqual(study('Your program is in Planning.', 'Planning'), ['Planning'], 'the only thing to check stays');
  assert.deepEqual(
    toCheck({ text: 'Python, Git and R', kind: 'skill', check: ['Git'] }),
    ['Git'],
    'skills stay as they are',
  );
  assert.deepEqual(toCheck({ text: 'Hardware skills', kind: 'skill', check: ['ware'] }), [], 'never half a word');
});
