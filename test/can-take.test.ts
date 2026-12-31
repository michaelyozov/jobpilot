import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import type { Profile } from '../src/resume/profile.ts';
import { canTake } from '../server/eligible.ts';
import { readFacts, requirementsIn } from '../server/facts.ts';
import { match } from '../server/match.ts';
import { NOTHING_SAID, type Setup, type Verdict } from '../server/setup.ts';
import { SAM } from './people.ts';

const NOW = new Date('2026-12-31T17:00:00Z');
/** Sam, second year, with every question answered. Each test changes only what it is about. */
const ANSWERED: Setup = {
  year: 2,
  graduates: '2029-04',
  coop: true,
  terms: ['Summer 2027'],
  months: [4],
  places: ['GTA', 'Remote'],
  status: 'citizen',
  languages: ['English'],
  licence: true,
};
interface Ad {
  title?: string;
  locations?: string[];
  description: string;
}
const decide = (ad: Ad, setup: Setup, profile: Profile | null = SAM): Verdict => {
  const job = { title: 'Software Developer Intern', locations: ['Toronto, ON'], ...ad };
  return canTake({ ...job, facts: readFacts(job) }, setup, profile, NOW);
};
/** A post that asks for one thing. */
const asks = (...lines: string[]): Ad => ({ description: `Requirements\n\n${lines.map((l) => `- ${l}`).join('\n')}` });
const take = (line: string, said: Partial<Setup> = {}, profile: Profile | null = SAM) =>
  decide(asks(line), { ...ANSWERED, ...said }, profile);
const kinds = (v: Verdict, answer: 'no' | 'ask') => v.reasons.filter((r) => r.answer === answer).map((r) => r.kind);
const show = (v: Verdict) => JSON.stringify(v);
const flat = (s: string) => s.replace(/\s+/g, ' ');

/* ---------- Each part alone: said and fits, said and fails, never said ---------- */
interface Case {
  kind: Verdict['reasons'][number]['kind'];
  line: string;
  fits: Partial<Setup>[];
  fails: Partial<Setup>[];
  unknown: Partial<Setup>;
}
const CASES: Case[] = [
  {
    kind: 'year',
    line: 'Currently enrolled in third or fourth year of a computer science degree',
    fits: [{ year: 3 }, { year: 4 }],
    fails: [{ year: 1 }, { year: 2 }],
    unknown: { year: null, graduates: null },
  },
  {
    kind: 'year',
    line: 'Must have completed at least two years of a computer science degree',
    fits: [{ year: 3 }, { year: 4 }],
    fails: [{ year: 1 }],
    unknown: { year: null, graduates: null },
  },
  {
    kind: 'program',
    line: 'Must be enrolled in a formal co-op program',
    fits: [{ coop: true }],
    fails: [{ coop: false }],
    unknown: { coop: null },
  },
  {
    kind: 'dates',
    line: 'Must have a graduation date between December 2027 and August 2028',
    fits: [{ graduates: '2027-12' }, { graduates: '2028-04' }, { graduates: '2028-08' }],
    fails: [{ graduates: '2027-11' }, { graduates: '2028-09' }, { graduates: '2029-04' }],
    unknown: { graduates: null, year: null },
  },
  {
    kind: 'status',
    line: 'Must be a Canadian citizen or permanent resident',
    fits: [{ status: 'citizen' }, { status: 'resident' }],
    fails: [{ status: 'permit' }],
    unknown: { status: null },
  },
  {
    kind: 'status',
    line: 'Must be a Canadian citizen',
    fits: [{ status: 'citizen' }],
    fails: [{ status: 'resident' }, { status: 'permit' }],
    unknown: { status: null },
  },
  {
    kind: 'licence',
    line: "A valid driver's licence is required",
    fits: [{ licence: true }],
    fails: [{ licence: false }],
    unknown: { licence: null },
  },
  {
    kind: 'language',
    line: 'Must be fluent in French',
    fits: [{ languages: ['French'] }, { languages: ['English', 'French'] }],
    fails: [{ languages: ['English'] }],
    unknown: { languages: [] },
  },
  {
    kind: 'language',
    line: 'Must be bilingual in English and French',
    fits: [{ languages: ['English', 'French'] }],
    fails: [{ languages: ['English'] }, { languages: ['French'] }],
    unknown: { languages: [] },
  },
];
for (const c of CASES) {
  // Without a resume, so only the answers can decide.
  for (const said of c.fits)
    test(`fits: ${c.line} | ${JSON.stringify(said)}`, () => {
      const v = take(c.line, said, null);

      assert.ok(!v.reasons.some((r) => r.kind === c.kind), show(v));
      assert.notEqual(v.answer, 'cannot', show(v));
    });
  for (const said of c.fails)
    test(`can't take it: ${c.line} | ${JSON.stringify(said)}`, () => {
      const v = take(c.line, said, null);

      assert.equal(v.answer, 'cannot', show(v));
      assert.ok(kinds(v, 'no').includes(c.kind), show(v));
      const reason = v.reasons.find((r) => r.kind === c.kind)!;
      assert.ok(reason.quote.includes(c.line) || c.line.includes(reason.quote), 'it links to the sentence');
      assert.ok(reason.name.trim(), 'it says what the job needs');
    });
  test(`never said, so check it: ${c.line}`, () => {
    const v = take(c.line, c.unknown, null);

    assert.equal(v.answer, 'check', show(v));
    assert.ok(kinds(v, 'ask').includes(c.kind), show(v));
  });
}

/* ---------- When, how long and where ---------- */
const WHEN = (line: string): Ad => ({ title: 'Software Developer Co-op', description: `About the job\n\n${line}` });
const at = (ad: Ad, said: Partial<Setup>) => decide(ad, { ...ANSWERED, ...said }, null);
test('a term the student is not free for is a reason, and a free one is not', () => {
  const ad = WHEN('This is a full time co-op for the Fall 2027 term.');

  const busy = at(ad, { terms: ['Summer 2027'] }),
    free = at(ad, { terms: ['Summer 2027', 'Fall 2027'] });

  assert.equal(busy.answer, 'cannot', show(busy));
  assert.ok(kinds(busy, 'no').includes('dates'), show(busy));
  assert.equal(free.answer, 'can', show(free));
});
test('a length the student cannot work is a reason, and one that fits is not', () => {
  const ad = WHEN('This is a 16-month co-op.');

  const short = at(ad, { months: [4, 8] }),
    long = at(ad, { months: [4, 16] });

  assert.equal(short.answer, 'cannot', show(short));
  assert.ok(kinds(short, 'no').includes('length'), show(short));
  assert.equal(long.answer, 'can', show(long));
});
test('when the post offers two lengths, one that fits is enough', () => {
  const ad = WHEN('This is a 4 or 8 month co-op.');

  assert.equal(at(ad, { months: [8] }).answer, 'can');
  assert.equal(at(ad, { months: [4] }).answer, 'can');
  assert.equal(at(ad, { months: [16] }).answer, 'cannot');
});
test('a job in a city the student cannot work in is a reason, and one of several cities is enough', () => {
  const line = 'You must work in person from our Vancouver office 5 days a week.';
  const far = at({ ...WHEN(line), locations: ['Vancouver, BC'] }, { places: ['GTA'] }),
    near = at({ ...WHEN(line), locations: ['Vancouver, BC'] }, { places: ['Greater Vancouver'] }),
    either = at(
      { ...WHEN('You can work from our Vancouver or Toronto office.'), locations: ['Vancouver, BC', 'Toronto, ON'] },
      { places: ['GTA'] },
    );

  assert.equal(far.answer, 'cannot', show(far));
  assert.ok(kinds(far, 'no').includes('place'), show(far));
  assert.equal(near.answer, 'can', show(near));
  assert.equal(either.answer, 'can', show(either));
});
test('a remote job is fine for someone who can work remotely, wherever the office is', () => {
  const v = at(
    { ...WHEN('This position is fully remote within Canada.'), locations: ['Remote in Canada'] },
    { places: ['GTA', 'Remote'] },
  );

  assert.equal(v.answer, 'can', show(v));
});
test('a place too vague to compare never rules a job out', () => {
  for (const locations of [['Canada'], ['Multiple locations'], []]) {
    const v = at({ ...WHEN('Join us and build useful tools.'), locations }, { places: ['GTA'] });
    assert.notEqual(v.answer, 'cannot', `${locations}: ${show(v)}`);
  }
});
test('a term in the title counts, and the title is quoted', () => {
  const title = 'Software Developer Co-op (Fall 2027)',
    v = at({ title, description: 'We build tools for city buses.' }, { terms: ['Summer 2027'] });

  assert.equal(v.answer, 'cannot', show(v));
  assert.ok(title.includes(v.reasons.find((r) => r.answer === 'no')!.quote), show(v));
});

/* ---------- Things nobody can answer from here ---------- */
test('grades are never known, so they are always something to check', () => {
  const v = take('Currently enrolled in a computer science degree with a minimum 3.8 GPA');

  assert.equal(v.answer, 'check', show(v));
  assert.deepEqual(kinds(v, 'ask'), ['grades']);
});
test('a clearance is never known, even for a citizen', () => {
  const v = take('Must be able to obtain a Reliability security clearance');

  assert.equal(v.answer, 'check', show(v));
  assert.ok(kinds(v, 'ask').includes('clearance'), show(v));
});
test('years of experience are never "You can apply" for a student who has none', () => {
  for (const line of ['5+ years of experience with Java', '3+ years of professional Python experience']) {
    const v = take(line);
    assert.notEqual(v.answer, 'can', line);
    assert.ok(
      v.reasons.some((r) => r.kind === 'years'),
      show(v),
    );
  }
});
test('another kind of degree is never "You can apply"', () => {
  for (const line of [
    'Must be enrolled in a Bachelor of Nursing program',
    "Must be enrolled in a Master's or PhD program in computer science",
  ])
    assert.notEqual(take(line).answer, 'can', line);
});

/* ---------- The six lines from section 2 of the plan, for a second year student with every question answered ---------- */
for (const [line, answer, part] of [
  ['5+ years of experience with Java', null, 'years'],
  ['3+ years of professional Python experience', null, 'years'],
  ['Currently enrolled in third or fourth year of a computer science degree', 'cannot', 'year'],
  ['Must be in the final year of a computer science degree', 'cannot', 'year'],
  ['Must be enrolled in a formal co-op program at a Canadian university', null, 'program'],
  ['Currently enrolled in a computer science degree with a minimum 3.8 GPA', 'check', 'grades'],
] as const)
  test(`the plan's table, on the job itself: ${line}`, () => {
    const v = take(line, line.includes('co-op') ? { coop: null } : {});

    assert.notEqual(v.answer, 'can', show(v));
    if (answer) assert.equal(v.answer, answer, show(v));
    assert.ok(
      v.reasons.some((r) => r.kind === part && r.quote.includes(line)),
      show(v),
    );
  });

/* ---------- Ways it could wrongly turn a student away ---------- */
const NO_TO_ALL: Partial<Setup> = {
  year: 2,
  coop: false,
  status: 'permit',
  licence: false,
  languages: ['English'],
};
for (const line of [
  "Valid driver's licence preferred",
  'French is an asset',
  'Bilingualism in English and French is considered an asset',
  'Third or fourth year students preferred',
  'Ideally in the final year of your degree',
  'Preference will be given to Canadian citizens and permanent residents',
  "No driver's licence is required",
  'You do not need to be enrolled in a co-op program',
  'French is not required',
  'Fluent in English or French',
  'Must be a Canadian citizen, a permanent resident or hold a valid work permit',
  'Must be enrolled in a co-op program or a computer science degree',
  'Entering third or fourth year in September 2027',
  'Experience writing device drivers and software licence checks',
  'Fluent in the language of data',
])
  test(`not a reason to say no: ${line}`, () => {
    const v = take(line, NO_TO_ALL);
    assert.notEqual(v.answer, 'cannot', show(v));
  });
test('things under "nice to have" never rule a job out', () => {
  const v = decide(
    {
      description:
        "Requirements\n\n- Python\n\nNice to have\n\n- Fluent in French\n- A valid driver's licence\n- Enrolled in a co-op program",
    },
    { ...ANSWERED, ...NO_TO_ALL },
  );
  assert.notEqual(v.answer, 'cannot', show(v));
});
test('sentences about the company, and equal chances for everyone, are not requirements', () => {
  const v = decide(
    {
      description: `About us

Our founders met in the final year of their degree. We serve French speaking drivers across Canada and work with licensed drivers.

Requirements

- Python

Equal opportunity

We welcome everyone, whatever their citizenship, language or immigration status. We do not discriminate against permit holders.`,
    },
    { ...ANSWERED, ...NO_TO_ALL },
  );
  assert.equal(v.answer, 'can', show(v));
});
test('a rule written in a sentence, outside any list, still counts', () => {
  const line = 'To be eligible, you must be registered in a co-op program at your school.',
    v = decide(
      { description: `We build tools for city buses. ${line} Send us your resume.` },
      { ...ANSWERED, coop: false },
    );

  assert.equal(v.answer, 'cannot', show(v));
  assert.ok(line.includes(v.reasons.find((r) => r.answer === 'no')!.quote), show(v));
});
test('a missing skill is never a reason', () => {
  const v = decide(asks('Expert in Kubernetes, Rust and Go', 'Experience with Figma', 'Strong C++'), ANSWERED);
  assert.deepEqual(v, { answer: 'can', reasons: [] });
});
test('a post that asks for nothing can be taken', () => {
  assert.deepEqual(decide({ description: 'We build tools for city buses. Come and help.' }, ANSWERED), {
    answer: 'can',
    reasons: [],
  });
});

/* ---------- More than one thing at once ---------- */
test('one clear no is enough, and the unknown part is still listed', () => {
  const v = decide(asks('Must be enrolled in a formal co-op program', 'Must be fluent in French'), {
    ...ANSWERED,
    coop: false,
    languages: [],
  });
  assert.equal(v.answer, 'cannot', show(v));
  assert.deepEqual([kinds(v, 'no'), kinds(v, 'ask')], [['program'], ['language']]);
});
test('"Two things to check" counts two', () => {
  const v = decide(asks('Must be enrolled in a formal co-op program', "A valid driver's licence is required"), {
    ...ANSWERED,
    coop: null,
    licence: null,
  });
  assert.equal(v.answer, 'check', show(v));
  assert.deepEqual(kinds(v, 'ask').sort(), ['licence', 'program']);
});
test('two rules in one line are checked separately', () => {
  const v = take('Must be in third or fourth year and enrolled in a co-op program', { year: 3, coop: false });
  assert.equal(v.answer, 'cannot', show(v));
  assert.deepEqual(kinds(v, 'no'), ['program']);
});

/* ---------- The table on a job: the same parts, once the setup is answered ---------- */
const row = (line: string, said: Partial<Setup> = {}) => {
  const rows = match(requirementsIn(`Requirements\n\n- ${line}`), SAM, { ...NOTHING_SAID, ...said }, NOW);
  assert.equal(rows.length, 1, line);
  return rows[0]!;
};
test('an answer in the setup settles the part it is about', () => {
  for (const [line, said, state] of [
    ['Must be enrolled in a formal co-op program', { coop: true }, 'have'],
    ['Must be enrolled in a formal co-op program', { coop: false }, 'none'],
    ['Must be enrolled in a formal co-op program', {}, 'check'],
    ["A valid driver's licence", { licence: true }, 'have'],
    ["A valid driver's licence", { licence: false }, 'none'],
    ["A valid driver's licence", {}, 'check'],
    ['Fluent in English and French', { languages: ['English', 'French'] }, 'have'],
    ['Fluent in English and French', { languages: ['English'] }, 'partly'],
    ['Fluent in English and French', {}, 'check'],
    ['Must be a Canadian citizen', { status: 'citizen' }, 'have'],
    ['Must be a Canadian citizen', { status: 'permit' }, 'none'],
    ['Must be a Canadian citizen', {}, 'check'],
  ] as [string, Partial<Setup>, string][])
    assert.equal(row(line, said).state, state, `${line} | ${JSON.stringify(said)}`);
});
test('the unknown part is named, and it is the only one named', () => {
  for (const [line, name] of [
    ['Must be enrolled in a formal co-op computer science program', /co-?op/i],
    ['Currently enrolled in a computer science degree with a minimum 3.8 GPA', /gpa|grade|3\.8/i],
    ["Python, and a valid driver's licence", /licen[cs]e/i],
  ] as const) {
    const r = row(line);
    assert.equal(r.state, 'check', line);
    assert.equal(r.check.length, 1, `${line}: ${r.check}`);
    assert.match(r.check[0]!, name);
    assert.deepEqual(r.missing, [], line);
  }
});
test('a part that fails next to one that is met is "partly", and the failed part is named', () => {
  for (const [line, said, name] of [
    ['Currently enrolled in third or fourth year of a computer science degree', { year: 2 }, /third|3rd|year/i],
    ['Must be in the final year of a computer science degree', { year: 2, graduates: '2029-04' }, /final|year/i],
    ['Enrolled in a computer science co-op program', { coop: false }, /co-?op/i],
    ["Python, and a valid driver's licence", { licence: false }, /licen[cs]e/i],
    ['Python and Kubernetes', {}, /Kubernetes/],
  ] as [string, Partial<Setup>, RegExp][]) {
    const r = row(line, said);
    assert.equal(r.state, 'partly', line);
    assert.ok(
      r.missing.some((m) => name.test(m)),
      `${line}: ${r.missing}`,
    );
  }
});
test('years of experience are named, never skipped', () => {
  for (const line of ['5+ years of experience with Java', '3+ years of professional Python experience']) {
    const r = row(line);
    assert.notEqual(r.state, 'have', line);
    assert.ok(
      [...r.check, ...r.missing].some((n) => /year/i.test(n)),
      `${line}: ${[...r.check, ...r.missing]}`,
    );
  }
});
test('leaving the setup out is the same as saying nothing', () => {
  const asked = requirementsIn("Requirements\n\n- Enrolled in a co-op program\n- Python\n- A valid driver's licence");
  assert.deepEqual(match(asked, SAM), match(asked, SAM, NOTHING_SAID));
});

/* ---------- Rules that must hold for any post and any answers ---------- */
const LINES = [
  ...CASES.map((c) => c.line),
  '5+ years of experience with Java',
  'Must be in the final year of a computer science degree',
  'Currently enrolled in a computer science degree with a minimum 3.8 GPA',
  'Must be able to obtain a Reliability security clearance',
  "Must be enrolled in a Master's or PhD program",
  'French is an asset',
  'Python and SQL',
  'Kubernetes',
  'Strong communicator',
  'This is a 16-month co-op.',
  'This is a co-op for the Fall 2027 term.',
  'You must work in person from our Vancouver office.',
];
const anySetup = fc.record<Setup>({
  year: fc.option(fc.integer({ min: 1, max: 6 }), { nil: null }),
  graduates: fc.option(fc.constantFrom('2027-04', '2027-12', '2028-06', '2029-04'), { nil: null }),
  coop: fc.option(fc.boolean(), { nil: null }),
  terms: fc.subarray(['Winter 2027', 'Summer 2027', 'Fall 2027']),
  months: fc.subarray([4, 8, 12, 16]),
  places: fc.subarray(['GTA', 'Greater Vancouver', 'Remote']),
  status: fc.option(fc.constantFrom('citizen', 'resident', 'permit', 'other'), { nil: null }),
  languages: fc.subarray(['English', 'French']),
  licence: fc.option(fc.boolean(), { nil: null }),
});
const anyAd = fc.record({
  title: fc.constantFrom('Developer Intern', 'Developer Co-op (Fall 2027)', 'Analyst, 8 months', '  Odd   title '),
  locations: fc.subarray(['Toronto, ON', 'Vancouver, BC', 'Remote in Canada', 'Canada']),
  description: fc
    .tuple(
      fc.constantFrom('Requirements\n', 'Who you are:\n', 'Nice to have\n', ''),
      fc.array(fc.oneof({ weight: 5, arbitrary: fc.constantFrom(...LINES) }, fc.string({ maxLength: 40 })), {
        maxLength: 7,
      }),
      fc.constantFrom('- ', '• ', '\t*  ', ''),
    )
    .map(([head, lines, dot]) => `${head}\n${lines.map((l) => dot + l).join('\n')}`),
});
const anyProfile = fc.constantFrom<(Profile | null)[]>(SAM, null);
const RUNS = { numRuns: 400 };
test('saying nothing never gives "You can\'t take this"', async () =>
  await fc.assert(
    fc.property(anyAd, anyProfile, (ad, profile) => {
      assert.notEqual(decide(ad, NOTHING_SAID, profile).answer, 'cannot');
    }),
    RUNS,
  ));
test('every quote is really in the post or its title', async () =>
  await fc.assert(
    fc.property(anyAd, anySetup, anyProfile, (ad, setup, profile) => {
      for (const r of decide(ad, setup, profile).reasons) {
        assert.ok(r.quote.trim(), 'a reason without a sentence');
        assert.ok(flat(ad.description).includes(flat(r.quote)) || flat(ad.title).includes(flat(r.quote)), r.quote);
      }
    }),
    RUNS,
  ));
test('the answer always agrees with its reasons', async () =>
  await fc.assert(
    fc.property(anyAd, anySetup, anyProfile, (ad, setup, profile) => {
      const v = decide(ad, setup, profile),
        said = v.reasons.map((r) => r.answer);
      assert.equal(v.answer, said.includes('no') ? 'cannot' : said.includes('ask') ? 'check' : 'can');
    }),
    RUNS,
  ));
/** Which reasons an answer could fairly settle. Anything else must stay a no. */
const ABOUT: Record<keyof Setup, string[]> = {
  year: ['year', 'dates'],
  graduates: ['dates', 'year'],
  coop: ['program'],
  terms: ['dates'],
  months: ['length', 'dates'],
  places: ['place'],
  status: ['status', 'clearance'],
  languages: ['language'],
  licence: ['licence'],
};
test('answering one more question never turns a no for another reason into a yes', async () =>
  await fc.assert(
    fc.property(
      anyAd,
      anySetup,
      anySetup,
      anyProfile,
      fc.constantFrom(...(Object.keys(ABOUT) as (keyof Setup)[])),
      (ad, setup, other, profile, field) => {
        const before = { ...setup, [field]: NOTHING_SAID[field] };
        if (!kinds(decide(ad, before, profile), 'no').some((k) => !ABOUT[field].includes(k))) return;

        const after = decide(ad, { ...before, [field]: other[field] }, profile);

        assert.equal(after.answer, 'cannot', `${field} = ${JSON.stringify(other[field])}`);
      },
    ),
    { numRuns: 1500 },
  ));
test('asking for more skills never changes the answer, and a skill is never a reason', async () =>
  await fc.assert(
    fc.property(
      fc.subarray(LINES, { minLength: 1, maxLength: 5 }),
      fc.subarray(['Kubernetes', 'Expert in Rust', 'Go and Figma', 'Python'], { minLength: 1 }),
      anySetup,
      (lines, skills, setup) => {
        const without = decide(asks(...lines), setup),
          withThem = decide(asks(...lines, ...skills), setup);
        assert.equal(withThem.answer, without.answer);
        assert.ok(!withThem.reasons.some((r) => r.kind === 'skill'));
      },
    ),
    RUNS,
  ));
test('deciding never changes what the person said', () => {
  const setup = structuredClone(ANSWERED),
    ad = asks(...LINES);
  decide(ad, setup);
  assert.deepEqual(setup, ANSWERED);
});
test('a row says "have it" only when nothing is unknown and nothing is missing', async () =>
  await fc.assert(
    fc.property(fc.subarray(LINES, { minLength: 1, maxLength: 3 }), anySetup, (lines, setup) => {
      const text = lines.map((l) => l.replace(/\.$/, '')).join(', and ');
      for (const r of match(requirementsIn(`Requirements\n\n- ${text}`), SAM, setup, NOW)) {
        const said = `${r.state} | check: ${r.check} | missing: ${r.missing} | ${r.text}`;
        if (r.state === 'have') assert.deepEqual([r.check, r.missing], [[], []], said);
        if (r.state === 'check') assert.ok(r.check.length && !r.missing.length, said);
        if (r.state === 'partly') assert.ok(r.missing.length, said);
      }
    }),
    RUNS,
  ));
