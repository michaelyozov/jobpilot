import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requirementsIn } from '../server/facts.ts';
import { match } from '../server/match.ts';
import { normalizeProfile } from '../../src/resume/profile.ts';

const student = normalizeProfile({
  contact: { name: 'Sam Rivera', email: '', phone: '', location: '', links: [] },
  summary: '',
  education: [
    { degree: 'BSc in Computer Science', school: 'Lakeside University', dates: 'Sept 2025 to Apr 2029', details: [] },
  ],
  skills: [{ group: 'Languages', items: ['Python', 'Java'] }],
  projects: [],
  experience: [],
});
const stateOf = (line: string) =>
  match(requirementsIn(`Requirements\n\n- ${line}\n- Python`), student).find((r) => r.text === line)?.state;

for (const line of [
  '5+ years of experience with Java',
  '3+ years of professional Python experience',
  'Currently enrolled in third or fourth year of a computer science degree',
  'Must be in the final year of a computer science degree',
  'Must be enrolled in a formal co-op program at a Canadian university',
  'Currently enrolled in a computer science degree with a minimum 3.8 GPA',
])
  test(`not "have it" on the subject alone: ${line}`, () => assert.notEqual(stateOf(line), 'have'));

test('a plain skill the resume shows is still "have it"', () =>
  assert.equal(stateOf('Experience with Python'), 'have'));
