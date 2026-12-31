/** Tests for learnNext(), written before it. Run them with: npm run learn. Every answer below was worked out by hand. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { learnNext, type OpenJob } from '../../server/learn.ts';

const jobs = (...missing: string[][]): OpenJob[] => missing.map((m, i) => ({ id: i + 1, missing: m }));

test('one skill that finishes two jobs', () => {
  assert.deepEqual(learnNext(jobs(['Docker'], ['Docker'])), [{ skill: 'Docker', jobs: [1, 2] }]);
});
test('the skill that finishes the most jobs comes first', () => {
  assert.deepEqual(learnNext(jobs(['SQL'], ['Docker'], ['Docker'])), [
    { skill: 'Docker', jobs: [2, 3] },
    { skill: 'SQL', jobs: [1] },
  ]);
});
test('a job that needs two skills counts once both are learned', () => {
  // Docker finishes 1 and 2. After that, SQL finishes 3 and 4, because 4 only had SQL left.
  assert.deepEqual(learnNext(jobs(['Docker'], ['Docker'], ['SQL'], ['Docker', 'SQL'])), [
    { skill: 'Docker', jobs: [1, 2] },
    { skill: 'SQL', jobs: [3, 4] },
  ]);
});
test('equal skills go in the order of the alphabet, so the answer never jumps around', () => {
  assert.deepEqual(
    learnNext(jobs(['SQL'], ['Docker'])).map((s) => s.skill),
    ['Docker', 'SQL'],
  );
});
test('it stops at the number asked for, and has nothing to say about no jobs', () => {
  assert.equal(learnNext(jobs(['A'], ['B'], ['C']), 2).length, 2);
  assert.deepEqual(learnNext([]), []);
});
const some = fc
  .array(fc.uniqueArray(fc.constantFrom('A', 'B', 'C', 'D', 'E'), { minLength: 1, maxLength: 3 }), { maxLength: 12 })
  .map((m) => jobs(...m));
test('whatever the jobs are, no job or skill is counted twice, and every counted job is really finished', async () => {
  await fc.assert(
    fc.property(some, (all) => {
      const steps = learnNext(all, 5),
        skills = steps.map((s) => s.skill),
        done = steps.flatMap((s) => s.jobs),
        known = new Set<string>();
      assert.equal(new Set(skills).size, skills.length);
      assert.equal(new Set(done).size, done.length);
      for (const s of steps) {
        known.add(s.skill);
        for (const id of s.jobs) assert.ok(all.find((j) => j.id === id)!.missing.every((m) => known.has(m)));
      }
    }),
  );
});
test('3,000 jobs take under 100 ms', () => {
  const skills = Array.from({ length: 60 }, (_, i) => `Skill ${i}`),
    many = Array.from({ length: 3000 }, (_, i) => ({
      id: i,
      missing: [...new Set([skills[(i * 7) % 60]!, skills[(i * 13) % 60]!])],
    }));
  const at = performance.now();
  learnNext(many);
  assert.ok(performance.now() - at < 100);
});
