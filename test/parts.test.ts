import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { payIn, requirementsIn, type Requirement } from '../server/facts.ts';
import { match, matcher, forOrder, tally } from '../server/match.ts';
import { partsOf } from '../server/parts.ts';
import { NOTHING_SAID, PARTS, type Setup } from '../server/setup.ts';
import { skillsIn } from '../server/skills.ts';
import type { Profile } from '../src/resume/profile.ts';
import { SAM } from './people.ts';

const NOW = new Date(2026, 11, 31);
/** One line of a post, read the way the app reads it. */
const ask = (line: string): Requirement => {
  const r = requirementsIn(`Requirements\n• ${line}`)[0];
  assert.ok(r, `not read as a requirement: ${line}`);
  return r;
};
const row = (line: string, setup: Partial<Setup> = {}, who: Profile = SAM) =>
  match([ask(line)], who, { ...NOTHING_SAID, ...setup }, NOW)[0]!;
const part = (line: string, kind: string, setup: Partial<Setup> = {}, who: Profile = SAM) =>
  partsOf(ask(line), { profile: who, setup: { ...NOTHING_SAID, ...setup }, now: NOW }).find((p) => p.kind === kind);
const school = (degree: string, dates: string, details: string[] = []): Profile => ({
  ...SAM,
  education: [{ id: 'd1', degree, school: 'Lakeside University', dates, details }],
});

test('years of experience are a part of their own', () => {
  const r = row('5+ years of experience with Java');
  assert.equal(r.state, 'partly');
  assert.deepEqual(r.missing, ['5 years of Java']);
  assert.equal(part('3+ years of professional Python experience', 'years')?.answer, 'no');
});
test('unrelated work is never added up as experience with a skill', () => {
  const cook: Profile = {
    ...SAM,
    education: [],
    projects: [],
    experience: [
      {
        id: 'e1',
        title: 'Cook',
        org: 'Harbour Diner',
        dates: 'Jan 2015 to present',
        note: '',
        bullets: [{ id: 'f1', text: 'Cooked for 80 people a night' }],
      },
    ],
  };
  assert.equal(part('5+ years of experience with Java', 'years', {}, cook)?.answer, 'ask');
});
test('years count when one dated job shows both the skill and the time', () => {
  const dev: Profile = {
    ...SAM,
    experience: [
      {
        id: 'e1',
        title: 'Developer',
        org: 'Maple Tools',
        dates: 'Jan 2020 to Dec 2024',
        note: '',
        bullets: [{ id: 'f1', text: 'Wrote billing services in Java' }],
      },
    ],
  };
  const r = row('3+ years of experience with Java', {}, dev);
  assert.equal(r.state, 'have');
  assert.ok(r.proof.some((p) => p.text === 'Developer, Jan 2020 to Dec 2024'));
  assert.notEqual(row('8+ years of experience with Java', {}, dev).state, 'have');
});
test('zero to two years shuts nobody out', () =>
  assert.equal(row('0-2 years of experience with Python').state, 'have'));

test('year of study comes from the setup', () => {
  const line = 'Currently enrolled in third or fourth year of a computer science degree';
  assert.equal(row(line, { year: 3 }).state, 'have');
  const second = row(line, { year: 2 });
  assert.equal(second.state, 'partly');
  assert.deepEqual(second.missing, ['third or fourth year']);
  assert.equal(part('Second-year students or above in a university program', 'year', { year: 5 })?.answer, 'yes');
  assert.equal(part('Undergraduate student entering third or fourth year', 'year', { year: 2 })?.answer, 'yes');
  assert.equal(part('Have completed at least 1 year of university', 'year', { year: 2 })?.answer, 'yes');
  assert.equal(part('Enrolled in a university program with 3+ years completed', 'year', { year: 2 })?.answer, 'no');
});
test('degree dates can rule a year out, but never confirm one', () => {
  assert.equal(part('Currently in third year of a university degree', 'year')?.answer, 'no');
  assert.equal(part('Currently in second year of a university degree', 'year')?.answer, 'ask');
  assert.equal(part('Currently in first year of a university degree', 'year')?.answer, 'ask');
  assert.equal(
    part('Currently in third year of a university degree', 'year', {}, school('BSc in Computer Science', ''))?.answer,
    'ask',
  );
});
test('final year follows the date someone finishes', () => {
  const line = 'Must be in the final year of a computer science degree';
  assert.equal(part(line, 'year', { graduates: '2027-04' })?.answer, 'yes');
  assert.equal(part(line, 'year', { graduates: '2029-04' })?.answer, 'no');
  assert.equal(part(line, 'year', {}, school('BSc in Computer Science', ''))?.answer, 'ask');
});
test('a finish date is compared by the month', () => {
  const line = 'Expected graduation date of November 2028 or later';
  assert.equal(part(line, 'dates', { graduates: '2028-10' })?.answer, 'no');
  assert.equal(part(line, 'dates', { graduates: '2028-11' })?.answer, 'yes');
  assert.equal(part(line, 'dates', {}, school('BSc', '2024 to 2028'))?.answer, 'ask');
});
test('co-op is a question until the person answers it', () => {
  const line = 'Must be enrolled in a formal co-op program';
  assert.deepEqual([row(line).state, row(line).check], ['check', ['a co-op program at your school']]);
  assert.equal(part(line, 'program', { coop: true })?.answer, 'yes');
  assert.equal(part(line, 'program', { coop: false })?.answer, 'no');
});
test('grades are compared only when both sides give a number', () => {
  const line = 'Currently enrolled in a computer science degree with a minimum 3.8 GPA',
    at = (gpa: string) => row(line, {}, school('BSc in Computer Science', 'Sept 2025 to Apr 2029', [gpa]));
  assert.deepEqual(row(line).check, ['a 3.8 GPA']);
  assert.equal(at('GPA: 3.9/4.0').state, 'have');
  assert.deepEqual([at('GPA: 3.2/4.0').state, at('GPA: 3.2/4.0').missing], ['partly', ['a 3.8 GPA']]);
  assert.equal(at('GPA: 10/12').state, 'check');
});
test('a post that takes citizens, residents and permits fits all three', () => {
  const line = 'Must be a Canadian citizen or permanent resident or have a valid work permit';
  for (const status of ['citizen', 'resident', 'permit'] as const) assert.equal(row(line, { status }).state, 'have');
  assert.equal(row(line).state, 'check');
});
test('citizenship rules answer only from what the person said', () => {
  const only = (status: Setup['status']) => part('Must be a Canadian citizen', 'status', { status })?.answer;
  assert.deepEqual(
    [only('citizen'), only('resident'), only('permit'), only('other'), only(null)],
    ['yes', 'no', 'no', 'no', 'ask'],
  );
  const two = (status: Setup['status']) =>
    part('Must be a Canadian citizen or permanent resident', 'status', { status })?.answer;
  assert.deepEqual([two('citizen'), two('resident'), two('permit'), two(null)], ['yes', 'yes', 'no', 'ask']);
  const legal = (status: Setup['status']) => part('Legally entitled to work in Canada', 'status', { status })?.answer;
  assert.deepEqual(
    [legal('citizen'), legal('resident'), legal('permit'), legal('other')],
    ['yes', 'yes', 'ask', 'ask'],
  );
});
test('a citizenship line shows what the answer rests on', () =>
  assert.deepEqual(row('Must be a Canadian citizen', { status: 'citizen' }).proof, [
    { text: 'Canadian citizen', where: 'Your setup', for: [] },
  ]));
test('clearance is always a question', () => {
  for (const status of ['citizen', null] as const)
    assert.equal(part('Must be able to obtain a security clearance', 'clearance', { status })?.answer, 'ask');
});
test('a licence comes from the setup or the resume, and a full one is asked about', () => {
  assert.equal(row("Valid driver's licence", { licence: true }).state, 'have');
  assert.equal(row("Valid driver's licence", { licence: false }).state, 'none');
  assert.equal(row("Valid driver's licence").state, 'check');
  assert.equal(row("Valid full G driver's licence", { licence: true }).state, 'check');
  assert.deepEqual(row("Valid driver's licence and access to a reliable vehicle", { licence: true }).check, [
    'a car you can use',
  ]);
});
test('each language is its own part', () => {
  const line = 'Fluency in English and French, both written and spoken';
  assert.deepEqual(row(line, { languages: ['English'] }).missing, ['French']);
  assert.equal(row(line, { languages: ['English', 'French'] }).state, 'have');
  assert.equal(row(line).state, 'check');
  assert.equal(row('Fluent in English or French', { languages: ['French'] }).state, 'have');
  assert.equal(row('Bilingual (English and French) is required', { languages: ['English'] }).state, 'partly');
});
test('length and dates come from the setup', () => {
  const line = 'Must be available for a 16-month term starting May 2027';
  assert.equal(row(line, { months: [16], terms: ['Summer 2027'] }).check.length + row(line).missing.length, 0);
  assert.deepEqual(row(line, { months: [4], terms: ['Summer 2027'] }).missing, ['16 months']);
  assert.equal(part(line, 'dates', { terms: ['Fall 2027'] })?.answer, 'no');
  assert.equal(row(line).state, 'check');
});
test("a master's degree is not met by someone studying for a bachelor's", () => {
  const r = row("Enrolled in a Master's or PhD program in computer science");
  assert.equal(r.state, 'none');
  assert.ok(r.missing.includes("a master's degree or a PhD"));
  assert.equal(part('Pursuing a Bachelor’s, Master’s or PhD in computer science', 'level')?.answer, 'yes');
});
test('a degree that must be finished is a question for a student', () =>
  assert.deepEqual(row("Bachelor's degree in Computer Science").check, ['a finished degree']));
test('one kind of engineering is not another', () => {
  const ee = school('BEng in Electrical Engineering', 'Sept 2025 to Apr 2029');
  assert.equal(part('Pursuing a degree in Mechanical Engineering', 'subject', {}, ee)?.answer, 'no');
  assert.equal(part('Pursuing an engineering degree', 'subject', {}, ee)?.answer, 'yes');
  assert.equal(
    part('Pursuing a degree in Mechanical Engineering or a related field', 'subject', {}, ee)?.answer,
    'ask',
  );
});

test('a choice of skills needs one, and a list needs all', () => {
  assert.equal(row('Experience with Python, Kotlin or Rust').state, 'have');
  assert.equal(row('Experience with Python, Kotlin and Rust').state, 'partly');
  assert.deepEqual(row('Experience with Python, Kotlin and Rust').missing, ['Kotlin', 'Rust']);
  assert.equal(row('A language such as Python, Kotlin or Rust').state, 'have');
});
test('"such as" only covers its own list', () => {
  const r = row('Proficiency in Python and experience with a deep learning framework such as PyTorch');
  assert.equal(r.state, 'partly');
  assert.ok(r.missing.includes('PyTorch'));
});
test("a tool Workterm doesn't know is a question, not a yes", () => {
  assert.deepEqual(row('Proficiency in Python, Git and Wireshark').check, ['Wireshark']);
  assert.equal(row('Proficiency in Python, Git and Wireshark').state, 'check');
  assert.equal(row('Experience with embedded Python runtimes').state, 'check');
});
test('expert knowledge is asked about', () => assert.equal(row('Expert knowledge of Python').state, 'check'));
test('money and GitHub projects are not skills', () => {
  assert.deepEqual(skillsIn('Pay is $25 to $35 CAD per hour'), []);
  assert.deepEqual(skillsIn('GitHub projects you can point to'), []);
  assert.deepEqual(skillsIn('Experience with a 3D CAD tool and GitHub'), ['Git', 'CAD']);
});
test('a line with nothing to check stays with the person', () => {
  assert.equal(row('Great teammate who is curious').state, 'judge');
  assert.deepEqual(row('Great teammate who is curious').check, []);
});

const LINES = [
  '5+ years of experience with Java',
  'Python and Kubernetes',
  'Java or Python',
  'Rust',
  'Currently enrolled in third or fourth year of a computer science degree',
  'Must be enrolled in a formal co-op program at a Canadian university',
  'Must be a Canadian citizen',
  'Legally entitled to work in Canada',
  "Valid driver's licence",
  'Fluency in English and French',
  'Must be available for an 8-month term starting May 2027',
  'Minimum GPA of 3.5',
  'Able to work on-site in Toronto',
  'Great teammate',
];
const setups: fc.Arbitrary<Setup> = fc.record({
  year: fc.option(fc.integer({ min: 1, max: 6 })),
  graduates: fc.option(fc.constantFrom('2027-04', '2028-12', '2029-04')),
  coop: fc.option(fc.boolean()),
  terms: fc.subarray(['Summer 2027', 'Fall 2027', 'Winter 2028']),
  months: fc.subarray([4, 8, 12, 16]),
  places: fc.subarray(['GTA', 'Ottawa', 'Remote']),
  status: fc.option(fc.constantFrom('citizen' as const, 'resident' as const, 'permit' as const, 'other' as const)),
  languages: fc.subarray(['English', 'French']),
  licence: fc.option(fc.boolean()),
});
test('"have it" only when every part is yes, and every state follows from its parts', async () =>
  await fc.assert(
    fc.property(setups, fc.constantFrom(...LINES), (setup, line) => {
      const r = ask(line),
        parts = partsOf(r, { profile: SAM, setup, now: NOW }),
        got = match([r], SAM, setup, NOW)[0]!,
        has = (a: string) => parts.some((p) => p.answer === a);
      for (const p of parts) assert.ok(PARTS.includes(p.kind) && p.name.length > 0);
      assert.equal(got.state === 'judge', parts.length === 0);
      assert.equal(got.state === 'have', parts.length > 0 && !has('no') && !has('ask'));
      assert.equal(got.state === 'check', has('ask') && !has('no'));
      assert.equal(got.state === 'partly', has('no') && has('yes'));
      if (got.state === 'have') assert.ok(got.proof.length > 0, line);
      assert.deepEqual(got.check, [...new Set(parts.filter((p) => p.answer === 'ask').map((p) => p.name))]);
    }),
    { numRuns: 500 },
  ));
test('saying nothing never turns a personal question into a yes', () => {
  const blank: Profile = { ...SAM, education: [], skills: [], projects: [], experience: [], summary: '' };
  for (const line of LINES)
    for (const p of partsOf(ask(line), { profile: blank, setup: NOTHING_SAID, now: NOW }))
      assert.equal(p.answer, p.kind === 'skill' ? 'no' : 'ask', `${line}: ${p.name}`);
});
test('citizenship never changes the count used for ordering', async () =>
  await fc.assert(
    fc.property(setups, setups, (a, b) => {
      const rows = LINES.map(ask),
        count = (s: Setup) => tally(matcher(SAM, forOrder(s), NOW)(rows));
      assert.deepEqual(count({ ...a, status: 'citizen' }), count({ ...a, status: b.status }));
    }),
    { numRuns: 100 },
  ));
test('only a full "have it" counts, and lines to judge are left out', () => {
  const rows = match(LINES.map(ask), SAM, NOTHING_SAID, NOW);
  assert.deepEqual(tally(rows), { met: rows.filter((r) => r.state === 'have').length, of: LINES.length - 1 });
});
test('earlier work terms and "several years" are asked about', () => {
  assert.equal(
    row('Must be enrolled in a co-op program and have completed 2 work terms', { coop: true }).state,
    'check',
  );
  assert.deepEqual(row('Several years of Python experience').check, ['several years of Python']);
});
test('a study permit is not a citizenship question', () =>
  assert.equal(part('Must hold a valid study permit', 'status', { status: 'citizen' })?.answer, 'ask'));
test('the plan to go back to school is theirs to confirm, until they say when they finish', () => {
  const line = 'Enrolled in a computer science degree and returning to school after the internship';
  assert.equal(row(line).state, 'check');
  assert.equal(row(line, { graduates: '2029-04' }).state, 'have');
});
test('broad words are shown by a course or a tool, and are a question when they are not', () => {
  assert.equal(row('Basic understanding of databases and data structures').state, 'have');
  assert.equal(row('Know at least one programming language').state, 'have');
  const none = { ...SAM, education: [], projects: [] };
  assert.deepEqual(
    partsOf(requirementsIn('Requirements\n\n- Understanding of data structures')[0]!, {
      profile: none,
      setup: NOTHING_SAID,
      now: NOW,
    }).map((p) => p.answer),
    ['ask'],
  );
  assert.equal(row('Basic understanding of databases and distributed systems').state, 'check');
});
test('computing fields are related to each other, and other fields are for the employer to decide', () => {
  assert.equal(row('Enrolled in a software engineering degree or a related field').state, 'have');
  assert.equal(row('Enrolled in a civil engineering degree or a related field').state, 'check');
  assert.equal(row('Enrolled in a computer engineering degree or a related field').state, 'check');
  assert.equal(row('Enrolled in Geographic Information Systems, Geography or an associated field').state, 'check');
});
test("a driver's licence is always the licence question, never a missing skill", () => {
  const all = partsOf(requirementsIn("Requirements\n\n- Valid driver's license and Python")[0]!, {
    profile: SAM,
    setup: NOTHING_SAID,
    now: NOW,
  });
  assert.deepEqual(
    all.map((p) => [p.kind, p.answer]),
    [
      ['licence', 'ask'],
      ['skill', 'yes'],
    ],
  );
});
test('pay with no unit is still pay, and no unit is made up', () => {
  const pay = (...all: string[]) => payIn(all)?.value ?? null;
  assert.equal(pay('Hiring Range: $25 - $28'), '$25 to $28');
  assert.equal(pay('The internship pays the equivalent of CAD 60,000 per year.'), '$60,000 a year');
  assert.equal(pay('Compensation', '$54,600.00 - $104,600.00'), '$54,600 to $104,600');
  for (const s of [
    'We manage $25 billion for our clients.',
    'Compensation includes a $50 gift card.',
    'Lunch costs $25.',
    'Our pay software moves $60 a second.',
    'Experience with CAD 2024 tools and salary data',
  ])
    assert.equal(pay(s), null, s);
});
test('a licence in good standing is not about school, and work experience is not years of school', () => {
  assert.equal(part("Valid driver's licence in good standing", 'grades'), undefined);
  assert.equal(part('At least 2 years of professional or academic experience in C++', 'year'), undefined);
});

test('examples joined by "and" are all asked for', () => {
  const r = row(
    'Experience with programming languages such as Python and C++, especially when it comes to controlling motors or tuning antennas',
  );
  assert.equal(r.state, 'partly');
  assert.deepEqual(r.missing, ['C++']);
  assert.equal(row('Experience with scripting languages such as Python or Perl').state, 'have');
});
test('one item from a mixed list of examples leaves the rest as a question', () => {
  const r = row('Experience with server tools such as Java, AWS Lambda, S3.');
  assert.equal(r.state, 'check');
  assert.deepEqual(
    r.proof.map((p) => p.for),
    [['Java']],
  );
  assert.match(r.check.join(), /AWS/);
  // Examples of one plain kind of thing: any of them shows it.
  assert.equal(row('Know a scripting language (e.g., Bash, Python)').state, 'have');
});
test('SystemVerilog is more than Verilog', () => {
  const who = (item: string): Profile => ({ ...SAM, skills: [{ group: 'Languages', items: [item] }] });
  const line = 'Experience with SystemVerilog, UVM, or random testing of chips.';
  assert.notEqual(row(line, {}, who('Verilog')).state, 'have');
  assert.equal(row(line, {}, who('SystemVerilog')).state, 'have');
  assert.equal(row('Experience with Verilog', {}, who('SystemVerilog')).state, 'have');
});
test('being free for all of the dates includes how long they are', () => {
  const line = 'Must be available full time from May 3 to December 17, 2027';
  const terms = ['Summer 2027', 'Fall 2027'];
  assert.equal(row(line, { terms, months: [8] }).state, 'have');
  assert.notEqual(row(line, { terms, months: [4] }).state, 'have');
});
test('a use the post singles out is a question of its own', () => {
  const both: Profile = { ...SAM, skills: [{ group: 'Languages', items: ['Python', 'C++'] }] };
  const r = row('Python and C++, particularly as it relates to controlling motors or tuning antennas.', {}, both);
  assert.deepEqual([r.state, r.check], ['check', ['controlling motors or tuning antennas']]);
  assert.equal(row('Python and C++, especially in a team environment', {}, both).state, 'have');
});
test('what is left to check is made of whole words', () => {
  const left = (line: string) => row(line).check;
  for (const line of [
    '1+ years of academic experience with programming languages such as C, C++, Python, etc',
    'If you know some statistics, you’ll be fine.',
    'If you know some statistics, you’ll put it into practice.',
    'Studying in a UX-adjacent field like design',
    'Experience with Linux-based tools',
  ])
    for (const c of left(line)) {
      assert.doesNotMatch(c, /^['’-]/, `${line}: ${c}`);
      const at = line.indexOf(c);
      if (at > 0) assert.doesNotMatch(line.slice(at - 1, at + 1), /^\p{L}{2}$/u, `${line}: ${c}`);
    }
  // A word that adds to the skill is still a question.
  assert.notEqual(row('Python-certified').state, 'have');
});
