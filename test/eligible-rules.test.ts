import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { canTake, limitsIn, taker } from '../server/eligible.ts';
import { readFacts } from '../server/facts.ts';
import { NOTHING_SAID, type Setup } from '../server/setup.ts';
import type { Profile } from '../src/resume/profile.ts';
import { SAM } from './people.ts';

const NOW = new Date(2026, 11, 31);
interface Extra {
  title?: string;
  locations?: string[];
  terms?: string[];
  lengths?: number[];
}
const post = (description: string, x: Extra = {}) => {
  const p = { title: 'Software Developer Intern', locations: [], ...x, description };
  return { ...p, facts: readFacts(p) };
};
const take = (description: string, setup: Partial<Setup> = {}, who: Profile | null = null, x: Extra = {}) =>
  canTake(post(description, x), { ...NOTHING_SAID, ...setup }, who, NOW);
const needs = (line: string) => `About us\n\nWe build maps.\n\nRequirements\n\n- ${line}\n- Python`;

test('a post with no limits can be taken', () =>
  assert.deepEqual(take('We build maps with friendly people.'), { answer: 'can', reasons: [] }));
test('a missing skill is never a reason', () =>
  assert.equal(take(needs('Kubernetes, Rust and five frameworks nobody has heard of'), {}, SAM).answer, 'can'));

test('a year of study the person is not in means they cannot, with the sentence', () => {
  const v = take(needs('Must be in third or fourth year of study'), { year: 2 });
  assert.deepEqual(v, {
    answer: 'cannot',
    reasons: [
      { kind: 'year', name: 'third or fourth year', answer: 'no', quote: 'Must be in third or fourth year of study' },
    ],
  });
  assert.equal(take(needs('Must be in third or fourth year of study'), { year: 3 }).answer, 'can');
  assert.equal(take(needs('Must be in third or fourth year of study')).answer, 'check');
});
test('a resume alone can raise a question, but only an answer in the setup can rule a job out', () => {
  const line = needs('Must be in third or fourth year of study');
  assert.equal(take(line, {}, SAM).answer, 'check');
  assert.equal(take(line, { year: 2 }, SAM).answer, 'cannot');
  assert.equal(take(line, { year: 3 }, SAM).answer, 'can');
});
test('a post that leaves a way around is a question', () => {
  assert.equal(
    take(needs('3rd or 4th year student (a 2nd year student may also be considered)'), { year: 2 }).answer,
    'check',
  );
  assert.equal(
    take('Requirements\n\n- 3rd or 4th year engineering student, or\n- 2nd year technology student', { year: 1 })
      .answer,
    'check',
  );
});
test('nice to have is never a limit', () => {
  for (const d of [
    'Nice to have\n\n- Third or fourth year student\n- Fluent in French',
    needs('Third year standing preferred'),
    needs('French is an asset'),
    'Preference will be given to Canadian citizens.',
    'Candidates should ideally be in third or fourth year of study.',
    'English is required, and French is an asset for applicants.',
  ])
    assert.equal(take(d, { year: 1, languages: ['English'], status: 'permit' }).answer, 'can', d);
});
test('finishing outside the window means they cannot', () => {
  const d = 'You must be graduating between December 2027 and August 2028.';
  assert.equal(take(d, { graduates: '2029-04' }).answer, 'cannot');
  assert.equal(take(d, { graduates: '2028-04' }).answer, 'can');
  assert.equal(take(d, {}, SAM).answer, 'check');
  assert.equal(take(d).answer, 'check');
});
test('co-op students only', () => {
  const d = 'Applicants must be enrolled in a co-op program at their university.';
  assert.deepEqual(
    [true, false, null].map((coop) => take(d, { coop }).answer),
    ['can', 'cannot', 'check'],
  );
  assert.equal(take('Our co-op program has helped students grow since 1999.', { coop: false }).answer, 'can');
});
test("a master's or PhD job is a question for a bachelor's student, because only the resume says so", () => {
  assert.equal(take(needs("Enrolled in a Master's or PhD program"), {}, SAM).answer, 'check');
  assert.equal(take(needs("Enrolled in a Master's or PhD program")).answer, 'check');
  assert.equal(take(needs("Enrolled in a Bachelor's, Master's or PhD program"), {}, SAM).answer, 'can');
  assert.equal(take('You will work with our PhD researchers.', {}, SAM).answer, 'can');
  assert.equal(take('We build robots.', {}, SAM, { title: 'PhD Research Intern' }).answer, 'check');
});
test('citizen, resident or permit: all three fit', () => {
  const d = needs('Must be a Canadian citizen or permanent resident or have a valid work permit');
  for (const status of ['citizen', 'resident', 'permit'] as const) assert.equal(take(d, { status }).answer, 'can');
});
test('citizens and residents only', () => {
  const d = 'Eligibility\n\nCandidates must be Canadian citizens or permanent residents of Canada.';
  const at = (status: Setup['status']) => take(d, { status }).answer;
  assert.deepEqual(
    [at('citizen'), at('resident'), at('permit'), at('other'), at(null)],
    ['can', 'can', 'cannot', 'cannot', 'check'],
  );
});
test('the right to work is a question for a permit, never a no', () => {
  const d = needs('Legally entitled to work in Canada');
  const at = (status: Setup['status']) => take(d, { status }).answer;
  assert.deepEqual([at('citizen'), at('resident'), at('permit'), at(null)], ['can', 'can', 'check', 'check']);
});
test('words about fairness are not a citizenship rule', () =>
  assert.equal(
    take('We hire without regard to race, citizenship or national origin.', { status: 'other' }).answer,
    'can',
  ));
test('security clearance is always a question', () => {
  const v = take(needs('Must be able to obtain a Secret security clearance'), { status: 'citizen' });
  assert.deepEqual([v.answer, v.reasons[0]?.kind], ['check', 'clearance']);
});
test('a licence and a language', () => {
  assert.equal(take(needs("Must have a valid driver's licence"), { licence: false }).answer, 'cannot');
  assert.equal(take(needs("Must have a valid driver's licence"), { licence: true }).answer, 'can');
  const both = take(needs('Fluent in English and French'), { languages: ['English'] });
  assert.deepEqual([both.answer, both.reasons.map((r) => r.name)], ['cannot', ['French']]);
});
test('years of experience are a question, never a wall', () => {
  assert.equal(take(needs('0-2 years of experience with Java'), {}, SAM).answer, 'can');
  assert.equal(take(needs('2+ years of experience with Java'), {}, SAM).answer, 'check');
  assert.equal(take(needs('Minimum 5 years of professional experience'), { year: 2 }, SAM).answer, 'check');
  assert.equal(take(needs('5 years of experience or an equivalent mix of school and work'), {}, SAM).answer, 'check');
  assert.equal(take(needs('Minimum 5 years of professional experience')).answer, 'check');
});
test('grades', () => {
  const smart: Profile = { ...SAM, education: [{ ...SAM.education[0]!, details: ['GPA: 3.9/4.0'] }] };
  assert.equal(take(needs('Minimum GPA of 3.5'), {}, smart).answer, 'can');
  assert.equal(take(needs('Minimum GPA of 3.95'), {}, smart).answer, 'check');
  assert.equal(take(needs('Minimum GPA of 3.5'), {}, SAM).answer, 'check');
});
test('the term in the post against the terms they are free', () => {
  const at = (terms: string[], offered = 'Summer 2027') =>
    take('We build maps.', { terms }, null, { title: `Developer Intern, ${offered}` }).answer;
  // Never said: no reason at all, or nearly every job would be a question.
  assert.deepEqual([at(['Summer 2027']), at(['Fall 2027']), at([])], ['can', 'cannot', 'can']);
  assert.equal(at(['Summer 2027'], 'Spring 2027'), 'check');
});
test('the length in the post against the months they have', () => {
  const at = (months: number[], line = 'This is a 16-month co-op.') => take(line, { months }).answer;
  assert.deepEqual([at([16]), at([4, 8]), at([])], ['can', 'cannot', 'can']);
  assert.equal(at([4], 'This is a 4 or 16 month co-op.'), 'can');
  assert.equal(at([8], 'This is a 4 month co-op.'), 'cannot');
  assert.equal(at([12], 'This is an 11 month co-op.'), 'can');
  assert.equal(at([4], 'This is a 6 month co-op.'), 'check');
  assert.equal(at([8], 'This co-op is a minimum of 4 months.'), 'can');
});
test('a term or length only the list of jobs gave is not in the post, so it is no reason', () => {
  const v = take('We build maps.', { terms: ['Fall 2027'], months: [4] }, null, {
    terms: ['Summer 2027'],
    lengths: [16],
  });
  assert.deepEqual(v, { answer: 'can', reasons: [] });
});
test('the place against where they can work, with a sentence that names it', () => {
  const at = (places: string[], locations: string[], line: string) => take(line, { places }, null, { locations });
  assert.equal(at(['GTA'], ['Toronto, ON'], 'Work from our Toronto office.').answer, 'can');
  const far = at(['GTA'], ['Montréal, QC'], 'We have fun. Our office is in Montreal.');
  assert.deepEqual([far.answer, far.reasons[0]?.quote], ['cannot', 'Our office is in Montreal.']);
  assert.equal(at(['GTA'], ['Vancouver, BC', 'Toronto, ON'], 'Work from our Vancouver office.').answer, 'can');
  assert.equal(at(['GTA'], ['Vancouver, BC'], 'Work from our Vancouver or Toronto office.').answer, 'check');
  // Nothing to quote, or nothing to compare with.
  assert.equal(at(['GTA'], ['Vancouver, BC'], 'We build maps.').answer, 'can');
  assert.equal(at([], ['Vancouver, BC'], 'Work from our Vancouver office.').answer, 'can');
});
test('another field of study is a question, never a no', () => {
  const at = (line: string) => take(needs(line), { year: 2 }, SAM).answer;
  assert.equal(at('Enrolled in a Bachelor of Nursing program'), 'check');
  assert.ok(!take(needs('Enrolled in a Bachelor of Nursing program')).reasons.some((r) => r.kind === 'subject'));
  assert.equal(at('Enrolled in a computer science degree'), 'can');
});
test('what the post says is not needed is not a limit', () => {
  for (const line of ["No driver's licence is required", 'You do not need to be enrolled in a co-op program'])
    assert.equal(take(needs(line), { licence: false, coop: false }).answer, 'can', line);
  // Here the words about not needing something are the rule.
  assert.notEqual(
    take(needs('Candidates who do not need to be sponsored for a work permit'), { status: 'other' }).answer,
    'can',
  );
});
test('two sentences that disagree are a question', () =>
  assert.equal(
    take('Applicants must be in third or fourth year.\n\nThis role is open to students in second year or above.', {
      year: 2,
    }).answer,
    'check',
  ));

const BITS = [
  'About us',
  'Requirements:',
  'Nice to have',
  '- Must be in third or fourth year of study',
  '- Canadian citizen or permanent resident',
  '- Legally entitled to work in Canada',
  "- Valid driver's licence",
  '- Fluent in English and French',
  '- 5+ years of professional experience',
  '- Minimum GPA of 3.7',
  '- Python and SQL',
  'This is an 8-month co-op starting May 2027.',
  'Applicants must be enrolled in a co-op program and must be graduating between December 2027 and August 2028, and this sentence goes on for a very long time so that it has to be cut before it can be shown on a small screen, which is why it keeps talking about maps, boats, trains, bridges, rivers and everything else we like to draw.',
  '',
  '…',
];
const setups: fc.Arbitrary<Setup> = fc.record({
  year: fc.option(fc.integer({ min: 1, max: 6 })),
  graduates: fc.option(fc.constantFrom('2027-04', '2028-04', '2029-04')),
  coop: fc.option(fc.boolean()),
  terms: fc.subarray(['Summer 2027', 'Fall 2027']),
  months: fc.subarray([4, 8, 12, 16]),
  places: fc.subarray(['GTA', 'Ottawa', 'Remote']),
  status: fc.option(fc.constantFrom('citizen' as const, 'resident' as const, 'permit' as const, 'other' as const)),
  languages: fc.subarray(['English', 'French']),
  licence: fc.option(fc.boolean()),
});
const posts = fc.array(fc.oneof({ weight: 4, arbitrary: fc.constantFrom(...BITS) }, fc.string({ maxLength: 40 })), {
  maxLength: 14,
});
test('every reason quotes words that are really in the post, and the answer follows from the reasons', async () =>
  await fc.assert(
    fc.property(posts, setups, (lines, setup) => {
      const p = post(lines.join('\n'), { locations: ['Toronto, ON'] }),
        v = canTake(p, setup, SAM, NOW),
        flat = [p.title, p.description].join('\n').replace(/\s+/g, ' ');
      for (const r of v.reasons) {
        assert.ok(r.quote.length > 0 && r.quote.length <= 280);
        assert.ok(flat.includes(r.quote), `${r.quote} not in ${flat}`);
        assert.notEqual(r.kind, 'skill');
        if (r.kind === 'subject') assert.equal(r.answer, 'ask');
      }
      const no = v.reasons.some((r) => r.answer === 'no');
      assert.equal(v.answer, no ? 'cannot' : v.reasons.length ? 'check' : 'can');
    }),
    { numRuns: 500 },
  ));
test('someone who said nothing is never told they cannot, with or without a resume', async () =>
  await fc.assert(
    fc.property(posts, (lines) => {
      assert.notEqual(
        canTake(post(lines.join('\n'), { locations: ['Toronto, ON'] }), NOTHING_SAID, null, NOW).answer,
        'cannot',
      );
    }),
    { numRuns: 300 },
  ));
test('reading many jobs at once gives the same answers', () => {
  const jobs = BITS.map((b) => post(needs(b))),
    setup = { ...NOTHING_SAID, year: 2 },
    all = taker(setup, SAM, NOW);
  for (const j of jobs) assert.deepEqual(all(j), canTake(j, setup, SAM, NOW));
  assert.ok(jobs.some((j) => limitsIn(j).length));
});
