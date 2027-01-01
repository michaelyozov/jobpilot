import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { canTake, limitsIn, taker } from '../server/eligible.ts';
import { areasOf } from '../server/areas.ts';
import { readFacts } from '../server/facts.ts';
import { listed, verdict } from '../server/jobs.ts';
import { match } from '../server/match.ts';
import { partsOf } from '../server/parts.ts';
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
  return { ...p, facts: readFacts(p, NOW) };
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

const SHORT: Partial<Setup> = { year: 2, graduates: '2029-04', coop: false, terms: ['Summer 2027'], months: [4] };
test('a summer job that ends in September is still a summer job', () => {
  const v = take('The internship starts May/June 2027 and goes on full time to August/September 2027.', SHORT, SAM);
  assert.equal(v.answer, 'can', JSON.stringify(v));
});
test('a job from May to December is not for someone with four months', () => {
  for (const [line, answer] of [
    ['8 Months: May 2027 to December 2027.', 'cannot'],
    ['Contract dates: May 3, 2027 - December 17, 2027', 'cannot'],
    ['Contract dates: May 17, 2027 - November 26, 2027', 'check'],
    ['Contract dates: May 3, 2027 - August 27, 2027', 'can'],
  ] as const) {
    const v = take(line, SHORT, SAM);
    assert.equal(v.answer, answer, `${line} ${JSON.stringify(v)}`);
    if (answer !== 'can') assert.deepEqual([v.reasons[0]!.kind, line.includes(v.reasons[0]!.quote)], ['length', true]);
  }
  assert.equal(take('We build maps.', SHORT, SAM, { title: 'Data Intern (May - December 2027)' }).answer, 'cannot');
});
test('"co-op or internship program" is a question for someone outside co-op, even next to a bonus', () => {
  const v = take(
    needs('Eligible for a formal co-op or internship program at your school; earlier experience is an asset.'),
    SHORT,
    SAM,
  );
  assert.deepEqual([v.answer, v.reasons.map((r) => r.kind)], ['check', ['program']]);
});
test('a required field the person does not study is a question', () => {
  const ee: Profile = { ...SAM, education: [{ ...SAM.education[0]!, degree: 'BEng in Electrical Engineering' }] },
    line =
      "Currently pursuing a Bachelor's or Master's degree in Computer Science (required), with a graduation date in 2029 (required). Candidates who worked between two degrees should have less than 2 years of relevant work experience.",
    v = take(needs(line), SHORT, ee);
  assert.deepEqual([v.answer, v.reasons.map((r) => r.kind)], ['check', ['subject']]);
  assert.equal(take(needs(line), SHORT, SAM).answer, 'can');
});
test('"or a related field" is a question here when it is a question in the table', () => {
  const v = take(needs('Enrolled in a degree in Commerce, Public Policy or a related field'), SHORT, SAM);
  assert.deepEqual([v.answer, v.reasons.map((r) => r.kind)], ['check', ['subject']]);
});

/** What the list of jobs says about a post, next to what the post says itself. */
const onList = (description: string, setup: Partial<Setup>, x: Extra = {}) => {
  const p = { title: 'Software Developer Intern', locations: ['Winnipeg, MB'], ...x, description },
    facts = readFacts({ ...p, list: 'a list' }),
    me = { ...NOTHING_SAID, ...setup },
    line = { ...p, facts, areas: areasOf(p.locations), months: x.lengths ?? [] };
  return listed(line, me, canTake(line, me, SAM, NOW));
};
test('the list of jobs never overrules a place the post names', () => {
  const at = (line: string) => onList(line, { places: ['GTA'] }).answer;
  assert.equal(at('This summer job is based in either Winnipeg or Toronto.'), 'check');
  assert.equal(at('You will work from our Winnipeg office.\n\nYou can work in Winnipeg, Toronto or Regina.'), 'check');
  assert.equal(at('This position is based in Toronto.'), 'check');
  assert.equal(at('We build maps.'), 'cannot');
  // Where the company has offices isn't where this job is.
  assert.equal(at('With offices in Toronto and Dallas, we are growing quickly.'), 'cannot');
  assert.equal(at('This position is in our Winnipeg office. We are headquartered in Toronto.'), 'cannot');
});
test('the list of jobs never overrules a term or a length the post names', () => {
  const x = { locations: ['Toronto, ON'], terms: ['Winter 2027'], lengths: [12] };
  assert.equal(onList('The job runs from May to August 2027.', SHORT, x).answer, 'can');
  assert.equal(onList('We build maps.', SHORT, x).answer, 'cannot');
});

const MUSTS = [
  'Enrolled in a degree in Commerce, Public Policy or a related field',
  'Pursuing a degree in Computer Science (required)',
  'Pursuing a degree in Mechanical Engineering',
  "Bachelor's degree in Computer Science",
  'Currently enrolled in third or fourth year of a computer science degree',
  'Must be in the final year of a degree',
  'Eligible for a co-op or internship program at your school; earlier experience is an asset.',
  'Must be enrolled in a formal co-op program at a Canadian university',
  'Enrolled in a computer science degree and returning to school after the internship',
  "Enrolled in a Master's or PhD program in computer science",
  'Expected graduation date of November 2028 or later',
  'Must be a Canadian citizen or permanent resident',
  'Legally entitled to work in Canada',
  "Valid full G driver's licence and access to a vehicle",
  'Fluency in English and French',
  'Must be available for an 8-month term starting May 2027',
  'Must be available full time from May 3 to December 17, 2027',
  'Able to work on-site in Vancouver',
  'Minimum GPA of 3.5',
  '3+ years of experience with Java',
  'Must be able to obtain a security clearance',
  'Python and SQL',
  'Expert in Kubernetes',
];
test('the verdict and the table agree: an open question that can decide the job is never a plain "can"', async () => {
  await fc.assert(
    fc.property(
      fc.subarray(MUSTS, { minLength: 1 }),
      setups,
      fc.constantFrom('BSc in Computer Science', 'BEng in Electrical Engineering', 'BA in History', ''),
      (lines, said, degree) => {
        // Someone who skipped when, how long and where is not asked about it on every job.
        const setup: Setup = {
            ...said,
            terms: said.terms.length ? said.terms : ['Summer 2027'],
            months: said.months.length ? said.months : [4],
            places: said.places.length ? said.places : ['GTA'],
          },
          who: Profile = { ...SAM, education: degree ? [{ ...SAM.education[0]!, degree }] : [] },
          p = post(`Requirements\n\n${lines.map((l) => `- ${l}`).join('\n')}`, { locations: ['Toronto, ON'] }),
          v = canTake(p, setup, who, NOW);
        for (const r of match(p.facts.requirements, who, setup, NOW)) {
          assert.ok(r.must, r.text);
          for (const part of partsOf(r, { profile: who, setup, now: NOW }))
            // A missing skill, or how well someone knows it, never decides a whole job.
            if (part.answer !== 'yes' && part.kind !== 'skill' && !/^(?:expert|an earlier co-op)/.test(part.name)) {
              assert.notEqual(r.state, 'have', r.text);
              assert.notEqual(v.answer, 'can', `${r.text} | ${part.name} | ${JSON.stringify(setup)}`);
            }
        }
      },
    ),
    { numRuns: 1_000 },
  );
});
test('French asked for in French counts', () => {
  for (const line of [
    'Maîtriser la langue française, tant parlée qu’écrite',
    'Bonne connaissance du français, à l’oral et à l’écrit',
    'Tu communiques en français tous les jours.',
    'La maîtrise du français est requise.',
  ]) {
    const v = take(`Ton profil\n\n- ${line}`, { languages: ['English'] }, SAM);
    assert.deepEqual([v.answer, v.reasons[0]?.name], ['cannot', 'French'], line);
    assert.equal(take(`Ton profil\n\n- ${line}`, { languages: ['English', 'French'] }, SAM).answer, 'can', line);
  }
  for (const line of [
    'La connaissance du français est un atout.',
    'La connaissance d’une autre langue que le français est un atout.',
    'Merci d’envoyer ton CV en français.',
  ])
    assert.equal(take(line, { languages: ['English'] }, SAM).answer, 'can', line);
});
test('a post written in French is a question for someone who has not said they work in French', () => {
  const d =
    'Nous cherchons une personne curieuse pour notre équipe de cartes. Vous allez dessiner des cartes pour les villes et les parcs avec nous, et présenter le travail dans une réunion chaque semaine.';
  const at = (languages: string[]) => take(d, { languages }, SAM);
  assert.deepEqual([at(['English']).answer, at(['English']).reasons[0]?.name], ['check', 'French']);
  assert.equal(at([]).answer, 'check');
  assert.equal(at(['French']).answer, 'can');
  // One French name or line in an English post changes nothing.
  assert.equal(take('We draw maps of the parks in Québec and love « la vie ».', {}, SAM).answer, 'can');
});
test('a college diploma or a new graduate asked for in French is a question', () => {
  const fr: Partial<Setup> = { languages: ['English', 'French'] };
  assert.equal(take('Être en voie d’obtenir un DEC ou un AEC en informatique', fr, SAM).answer, 'check');
  assert.equal(take('Type de poste : Nouveau diplômé', fr, SAM).answer, 'check');
  assert.equal(take('Job type: New graduate', {}, SAM).answer, 'check');
  assert.equal(
    take('Tu as complété au moins deux années d’un baccalauréat.', { ...fr, year: 1 }, SAM).answer,
    'cannot',
  );
  assert.equal(take('Tu as complété au moins deux années d’un baccalauréat.', { ...fr, year: 3 }, SAM).answer, 'can');
});
test('a job kept for one group of people is a question, and a welcome to everyone is not', () => {
  for (const d of [
    'This position is for students who self identify as First Nations, Inuit or Métis.',
    'Ce poste s’adresse aux étudiants qui s’auto-identifient comme membres des Premières Nations.',
    'This role is open only to Indigenous students.',
    'Requirements\n\n- Identify as having a visible or invisible disability.',
  ]) {
    const v = take(d, { languages: ['English', 'French'] }, SAM);
    assert.deepEqual([v.answer, v.reasons.map((r) => r.kind)], ['check', ['program']], d);
  }
  for (const d of [
    'We encourage people who identify as Indigenous or as women to apply.',
    'You will identify as many problems as you can.',
    'Priority is given to Indigenous candidates.',
    'We welcome applicants who identify as First Nations, Inuit or Métis.',
    'This role works with Indigenous communities and is open to all students.',
  ])
    assert.equal(take(d, {}, SAM).answer, 'can', d);
});
test('a background in another field is a question like a degree in it', () => {
  const v = take(needs('A background in Civil, Chemical, or Mechanical Engineering.'), SHORT, SAM);
  assert.deepEqual([v.answer, v.reasons.map((r) => r.kind)], ['check', ['subject']]);
  assert.equal(take(needs('A background in computer science'), SHORT, SAM).answer, 'can');
});
test('a job for students of one named school is a question for everyone else', () => {
  for (const d of [
    'We are hiring one intern this winter from Hillview University to work on our maps.',
    'Requirements\n\n- Currently enrolled in a computer science program at the University of Hillview.',
    'We are looking for a co-op student from Hillview University or Seabright College.',
  ]) {
    const v = take(d, { coop: true }, SAM);
    assert.equal(v.answer, 'check', d);
    assert.ok(
      v.reasons.some((r) => r.kind === 'program' && /Hillview/.test(r.name)),
      d,
    );
  }
  // Sam goes to Lakeside University.
  assert.equal(take('We are hiring one intern this winter from Lakeside University.', {}, SAM).answer, 'can');
  assert.equal(take('We are hiring one intern this winter from the University of Lakeside.', {}, SAM).answer, 'can');
  for (const d of [
    'You will work with students from Hillview University on our maps.',
    'Our founders met as students at Hillview University.',
    'Requirements\n\n- Currently enrolled at a university or college.',
    'Requirements\n\n- Currently enrolled at an Accredited University or College.',
    'We are looking for students from schools such as Hillview University.',
  ])
    assert.equal(take(d, {}, SAM).answer, 'can', d);
});
test('finished co-op terms, security rules and a job built for new graduates are questions', () => {
  for (const line of [
    'Completed one or more co-op terms of robot software.',
    'Must have completed at least two co-op work terms',
    'Must meet the eligibility requirements for our security-sensitive projects.',
  ])
    assert.equal(take(needs(line), SHORT, SAM).answer, 'check', line);
  assert.equal(take('A paid summer internship for a new graduate who likes maps.', {}, SAM).answer, 'check');
  for (const d of [
    'Nice to have\n\n- Completed one or more co-op terms of robot software.',
    'We also have a program for new graduates once you finish school.',
    'You will complete two projects in your co-op term.',
  ])
    assert.equal(take(d, {}, SAM).answer, 'can', d);
});
test('a post that was read but asks for nothing Workterm can find is a question', () => {
  const said = (description: string, setup: Partial<Setup> = {}, detail: 'read' | 'blocked' = 'read') => {
    const p = { ...post(description), detail, areas: [], months: [] };
    return verdict(p, { take: (l) => canTake(l, { ...NOTHING_SAID, ...setup }, SAM, NOW) });
  };
  const v = said('We build maps with friendly people. Join us this summer.');
  assert.equal(v?.answer, 'check');
  assert.deepEqual(
    v?.reasons.map((r) => [r.name, r.answer]),
    [['what they ask for', 'ask']],
  );
  assert.match(v!.reasons[0]!.quote, /found no list of requirements it could read/);
  assert.equal(said('Requirements\n\n- Python')?.answer, 'can');
  // Something that rules the person out still does.
  assert.equal(said('You must be in third year to apply.', { year: 1 })?.answer, 'cannot');
  // Nobody has read this one, so nobody can say what is or isn't in it.
  assert.deepEqual(said('', {}, 'blocked'), { answer: 'check', reasons: [] });
});
test('the programs a company runs for new graduates are not a demand for a finished degree', () => {
  for (const d of [
    'For students applying to our co-op or new graduate programs, no resume is needed!',
    'Candidates for our internships, co-ops and new grad roles meet the team first.',
    'You can apply to our new graduate program after your internship.',
  ])
    assert.equal(take(d, {}, SAM).answer, 'can', d);
  for (const d of ['This position is for new graduates.', 'Job type: New graduate', 'You must be a recent graduate.'])
    assert.equal(take(d, {}, SAM).answer, 'check', d);
});
test('where the company has offices is not where the job is', () => {
  const at = (d: string) => take(d, { places: ['Ontario'] }, SAM, { locations: ['Canada'] });
  const about = 'We are headquartered in Texas, with offices in Peru, Vancouver and Toronto, Canada, and Kenya.';
  assert.ok(!at(about).reasons.some((r) => /headquartered/.test(r.quote)));
  const v = at(`Location: Vancouver, BC\n\n${about}`);
  assert.deepEqual([v.answer, v.reasons.map((r) => r.quote)], ['check', ['Location: Vancouver, BC']]);
});
test('getting to work on your own is a question', () => {
  for (const line of [
    'Reliable transportation to work at our farm every day',
    'Candidates must have reliable transportation.',
    'Must have access to a vehicle',
  ]) {
    const v = take(needs(line), SHORT, SAM);
    assert.deepEqual([v.answer, v.reasons.map((r) => r.kind)], ['check', ['licence']], line);
  }
  for (const d of [
    'We design reliable transportation for big cities.',
    'Interest in transportation projects',
    'Nice to have\n\n- Access to a vehicle',
  ])
    assert.equal(take(d, {}, SAM).answer, 'can', d);
});
const BUSINESS: Profile = {
  ...SAM,
  education: [{ ...SAM.education[0]!, degree: 'BBA in Business Technology Management' }],
};
const kinds = (d: string, who: Profile) => {
  const v = take(d, { coop: true }, who);
  return [v.answer, [...new Set(v.reasons.map((r) => r.kind))]];
};
test('a field of study counts outside the list too', () => {
  for (const line of [
    'Education: Currently enrolled in a Computer Science or Software Engineering program.',
    'You are currently enrolled in a university degree. Your program is in Computer Science or Engineering.',
  ]) {
    const d = `Preferred skills\n\n- Python\n\nMore details\n\nSalary: see below\n\n${line}`;
    assert.deepEqual(kinds(d, BUSINESS), ['check', ['subject']], line);
    assert.equal(take(d, { coop: true }, SAM).answer, 'can', line);
  }
  assert.equal(take('Education: we pay for courses you take with us.', { coop: true }, BUSINESS).answer, 'can');
});
test('what a post calls desired education can still be needed', () => {
  const d = (line: string) => `Required skills\n\n- Python\n\n## Desired Education and Experience\n\n- ${line}`;
  assert.deepEqual(kinds(d('Presently enrolled in a Computer Science program'), BUSINESS), ['check', ['subject']]);
  assert.equal(take(d('Presently enrolled in a Computer Science program'), { coop: true }, SAM).answer, 'can');
  assert.deepEqual(kinds(d('Able to obtain a security clearance'), SAM), ['check', ['clearance']]);
  assert.equal(take(d('Experience with Rust'), { coop: true }, SAM).answer, 'can');
  // A field that is only preferred stays a bonus.
  const nice = '## Preferred Qualifications\n\n- Pursuing a degree in Computer Science';
  assert.equal(take(nice, { coop: true }, BUSINESS).answer, 'can');
});
test('a concentration is narrower than the degree it is in', () => {
  const line = needs('Pursuing a degree in Business Administration with a concentration in Human Resources');
  assert.deepEqual(kinds(line, BUSINESS), ['check', ['subject']]);
  const hr: Profile = {
    ...SAM,
    education: [{ ...SAM.education[0]!, degree: 'BBA in Business Administration, Human Resources' }],
  };
  assert.equal(take(line, { coop: true }, hr).answer, 'can');
});
test('a school named right after the kind of job is who the job is for', () => {
  const at = (d: string, title = 'Software Tester') => take(d, { coop: true }, SAM, { title });
  assert.equal(at('Software Tester Co-op - University of Hillview. This is for the long co-op.').answer, 'check');
  assert.equal(at('Software Tester Co-op - Lakeside University. This is for the long co-op.').answer, 'can');
  assert.equal(at('Our internship - run with care - starts in May.').answer, 'can');
});
test('a concentration with another way in is not asked about', () =>
  assert.equal(
    take(
      needs('Pursuing a business degree (concentration in Human Resources), or Computer Science'),
      { coop: true },
      SAM,
    ).answer,
    'can',
  ));
test('a term that is already over is a question, even for someone who skipped when they are free', () => {
  const at = (start: string) => take(`Start date: ${start}\n\nThis is a 4 month internship.`, {}, SAM);
  const v = at('May 2026');
  assert.deepEqual([v.answer, v.reasons.map((r) => r.name)], ['check', ['Summer 2026, which is over']]);
  for (const start of ['January 2027', 'May 2027']) assert.equal(at(start).answer, 'can', start);
});

test('after New Year, last year’s term still counts as over, unless the post names a newer one', () => {
  const january = new Date(2027, 0, 1),
    at = (description: string, title = 'Software Tester', terms?: string[]) => {
      const p = { title, description, locations: ['Toronto, ON'], ...(terms && { terms }) };
      return readFacts(p, january).term?.value ?? null;
    };
  assert.equal(at('Start date: May 2026'), 'Summer 2026');
  assert.equal(at('This is for Fall 2026.'), 'Fall 2026');
  assert.equal(at('This is for Summer 2026.', 'Software Tester, Summer 2027'), 'Summer 2027');
  assert.equal(at('This is for Summer 2026. Start date: May 2027'), 'Summer 2027');
  assert.equal(
    at('This is for Summer 2026.', 'Software Tester', ['Summer 2027']),
    'Summer 2027',
    'the job list knows better',
  );
  assert.equal(at('This is for Summer 2025.'), null, 'two years old says nothing');
  const p = post('Start date: May 2026', {});
  const v = canTake({ ...p, facts: readFacts(p, january) }, NOTHING_SAID, SAM, january);
  assert.deepEqual([v.answer, v.reasons.map((r) => r.name)], ['check', ['Summer 2026, which is over']]);
});
test('a post that lists more than one city isn’t ruled out by the first one', () => {
  const at = (line: string) =>
    take(`${line}\n\nRequirements\n\n- Enrolled in a university program`, { places: ['GTA'] }, SAM, {
      locations: ['Montréal, QC'],
    }).answer;
  for (const line of [
    'Primary Location: Montreal, QC\n\nAll Available Locations: Montreal, QC; Toronto, ON',
    'Lieu principal : Montréal, QC\n\nEmplacements additionnels : Montréal, QC; Toronto, ON',
    'Locations: Various Locations (Montreal, Toronto)',
  ])
    assert.equal(at(line), 'check', line);
  assert.equal(at('Primary Location: Montreal, QC'), 'cannot', 'one city is still one city');
});
