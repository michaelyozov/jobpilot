import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { payIn, readFacts, requirementsIn, sentences } from '../server/facts.ts';
import { skillsIn } from '../server/skills.ts';
import { match, tally } from '../server/match.ts';
import { compete } from '../server/competition.ts';
import { hueOf } from '../server/color.ts';
import { deflateSync } from 'node:zlib';
import { SAM } from './people.ts';

const post = (description: string, title = 'Software Developer, Co-op') =>
  readFacts({ title, description, locations: ['Toronto, ON'] });
const pay = (s: string) => payIn([s])?.value ?? null;

test('pay is read the way real posts write it', () => {
  for (const [say, want] of [
    ['Hourly Wage: $23-30 CAD/hr', '$23 to $30 an hour'],
    ['The expected base pay range is CAD $46 - CAD $53 per hour.', '$46 to $53 an hour'],
    ['The typical base pay range is CAD $4,600-CAD $5,600 per month.', '$4,600 to $5,600 a month'],
    ['Salary Range: $20.16/hour as per Schedule "B"', '$20.16 an hour'],
    ['a base salary of CA$1,850.00 per week', '$1,850 a week'],
    ['Salary: $60K - $75K per year', '$60,000 to $75,000 a year'],
    ['Taux horaire : $22.70 - $30.60', '$22.70 to $30.60 an hour'],
    ['The US hourly range is: $40-$52 USD and the Canada hourly range is: $41-$53 CAD', '$41 to $53 an hour'],
    ['We pay $45 USD per hour', '$45 an hour (US dollars)'],
  ] as const)
    assert.equal(pay(say), want, say);
});
test('money that is not pay stays out', () => {
  for (const s of [
    'We manage about $6B in assets.',
    'We raised $40 million this year.',
    'A $500 annual wellness allowance',
    'A yearly bonus of $2,000',
    'Our customers save $25 every time.',
    '$3,000 in year one',
  ])
    assert.equal(pay(s), null, s);
});
test('every fact carries words that are really in the post', () => {
  const d =
      'About us\n\nWe build maps.\n\nThis is an 8-month co-op starting May 2027. Pay is $28 to $34 per hour.\nThis is a hybrid position with 3 days per week in the office.\nApplication deadline: January 22, 2027\nPlease submit your resume and transcript.\n\nRequirements:\n• Currently enrolled in a computer science degree, third year\n• Python or Java\n• Clear communication',
    f = post(d),
    flat = (s: string) => s.replace(/\s+/g, ' ');
  assert.deepEqual(
    [f.pay?.value, f.length?.value, f.term?.value, f.work?.value, f.deadline?.value],
    ['$28 to $34 an hour', '8 months', 'Summer 2027', 'Hybrid', '2027-01-22'],
  );
  assert.deepEqual(
    f.documents.map((x) => x.value),
    ['Resume', 'Transcript'],
  );
  for (const x of [f.pay, f.length, f.term, f.work, f.deadline, f.study, ...f.documents])
    assert.ok(flat(d).includes(x!.quote), x!.quote);
});
test('nothing stated means nothing shown', () => {
  const f = post('We are a friendly team in Toronto. Come and build things with us.');
  assert.deepEqual(
    [f.pay, f.term, f.length, f.work, f.deadline, f.study, f.documents, f.requirements],
    [null, null, null, null, null, null, [], []],
  );
});
test('a length in weeks counts, vacation does not', () => {
  assert.equal(post('Length of internship: May 3 – August 6, 2027 (14 weeks)').length?.value, '14 weeks');
  assert.equal(post('This contract role comes with 10 weeks of vacation.').length, null);
});
test('years of experience and old terms are not the term', () => {
  assert.equal(post('You need 12 months of experience in a similar role.').length, null);
  assert.equal(post('Our Summer 2019 interns loved it.').term, null);
  assert.equal(post('You will be graduating between Fall 2027 and Summer 2028.').term, null);
});
test('facts never invent text, whatever the post says', async () => {
  const bits = fc.constantFrom(
    'Requirements:',
    '• Python',
    '• $30 per hour',
    'May 2027',
    '4 month co-op',
    '\n\n',
    'Nice to have',
    '• SQL and Excel',
    'Submit your resume.',
    '$',
    '- ',
    'e.g. Java',
    '   ',
    'Deadline: March 3, 2027',
    '…',
    '## Skills',
  );
  await fc.assert(
    fc.property(fc.array(fc.oneof(bits, fc.string({ maxLength: 30 })), { maxLength: 25 }), (parts) => {
      const d = parts.join('\n'),
        f = post(d, 'Analyst'),
        flat = d.replace(/\s+/g, ' ');
      for (const x of [f.pay, f.length, f.term, f.work, f.deadline, f.study, ...f.documents])
        if (x)
          for (const piece of x.quote.split('…'))
            for (const w of piece.trim().split(' ')) assert.ok(flat.includes(w), `${x.quote} not in ${flat}`);
      for (const r of f.requirements) assert.ok(d.replace(/\s+/g, ' ').includes(r.text));
    }),
    { numRuns: 400 },
  );
});
test('requirements come only from the parts that ask for something', () => {
  const r = requirementsIn(
    'What you will do\n• Write Java services\n\nQualifications\n• Python and SQL\n• A positive attitude\n\nNice to have\n• Docker\n\nBenefits\n• Free Excel training',
  );
  assert.deepEqual(
    r.map((x) => [x.text, x.must, x.kind]),
    [
      ['Python and SQL', true, 'skill'],
      ['A positive attitude', true, 'judge'],
      ['Docker', false, 'skill'],
    ],
  );
});
test('skills are matched as words, not letters', () => {
  assert.deepEqual(skillsIn('Go to market, R&D, C-suite, excel in school, express interest, react quickly'), ['React']);
  assert.deepEqual(skillsIn('Go, R, C and C++'), ['C++', 'C', 'Go', 'R']);
  assert.deepEqual(skillsIn('Node.js, CI/CD, ReactJS and Postgres'), ['React', 'Node.js', 'PostgreSQL', 'CI/CD']);
});
test('sentences keep abbreviations together', () =>
  assert.deepEqual(sentences('Tools, e.g. Python or R. Then more.'), ['Tools, e.g. Python or R.', 'Then more.']));

test('the match shows the exact resume line, and never more than it says', () => {
  const rows = match(
    requirementsIn(
      'Requirements\n• Python and Kubernetes\n• Java or Python\n• Rust\n• Enrolled in a computer science degree\n• Great teammate',
    ),
    SAM,
  );
  assert.deepEqual(
    rows.map((r) => r.state),
    ['partly', 'have', 'none', 'have', 'judge'],
  );
  assert.deepEqual(rows[0]!.missing, ['Kubernetes']);
  assert.deepEqual(tally(rows), { met: 2, of: 4 });
  const mine = JSON.stringify(SAM);
  for (const r of rows.filter((x) => x.kind === 'skill'))
    for (const p of r.proof)
      assert.ok(
        p.text.split(', ').every((t) => mine.includes(t)),
        p.text,
      );
});
test("a master's only job is not shown as met by a bachelor's student", () =>
  assert.equal(
    match(requirementsIn("Requirements\n• Enrolled in a Master's degree in computer science"), SAM)[0]!.state,
    'none',
  ));

test('the competition guess is explained by its reasons', () => {
  const base = { company: 'Maple Tools', openDays: 10, lists: 1, remote: false, locations: ['Guelph, ON'], skills: 2 };
  assert.deepEqual(compete(base), { level: 'lower', reasons: [{ text: 'Outside the biggest cities', more: false }] });
  assert.equal(compete({ ...base, company: 'Shopify', remote: true }).level, 'higher');
  assert.equal(compete({ ...base, openDays: null, locations: [] }).level, 'typical');
  assert.equal(compete({ ...base, openDays: null, locations: [] }).reasons.length, 0);
});

function png(color: [number, number, number, number], size = 24): Buffer {
  const chunk = (type: string, d: Buffer) => {
    const n = Buffer.alloc(4);
    n.writeUInt32BE(d.length);
    return Buffer.concat([n, Buffer.from(type, 'latin1'), d, Buffer.alloc(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', head),
    chunk(
      'IDAT',
      deflateSync(
        Buffer.concat(
          Array.from({ length: size }, () => Buffer.from([0, ...Array.from({ length: size }, () => color).flat()])),
        ),
      ),
    ),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
test('a company color is found, but never gray and never yellow', () => {
  assert.ok(Math.abs(hueOf(png([200, 20, 30, 255]))! - 25) < 8, 'red');
  const blue = hueOf(png([20, 80, 200, 255]))!;
  assert.ok(blue > 240 && blue < 275, `blue ${blue}`);
  for (const c of [
    [0, 0, 0, 255],
    [255, 255, 255, 255],
    [128, 128, 130, 255],
    [255, 210, 0, 255],
    [250, 200, 40, 255],
    [200, 20, 30, 0],
  ] as [number, number, number, number][])
    assert.equal(hueOf(png(c)), null, c.join());
  assert.equal(hueOf(Buffer.from('not a picture')), null);
});
test('graduating outside the asked years is never shown as met', () => {
  const ask = (s: string) => match(requirementsIn(`Requirements\n• ${s}`), SAM)[0]!;
  const late = ask(
    "Pursuing a Bachelor's degree in Computer Science, with a graduation date between December 2027 and Summer 2028",
  );
  assert.equal(late.state, 'partly');
  assert.deepEqual(late.missing, ['graduating 2027 to 2028']);
  assert.equal(ask('Pursuing a computer science degree, graduating between 2028 and 2030').state, 'have');
  assert.equal(ask('Enrolled in a computer science degree and expected to graduate in 2027').state, 'partly');
  assert.equal(ask('Pursuing a computer science degree, starting May 2027').state, 'have');
});
test('a window for finishing the degree counts however it is worded', () => {
  const ask = (text: string) => match([{ text, must: true, kind: 'study', skills: [], any: false }], SAM)[0]!; // Sam finishes in April 2029
  for (const no of [
    'Will obtain a Bachelor’s degree or higher between September 2027 and September 2028.',
    'Completing a degree in Computer Science by June 2028',
    'Expected graduation in 2027',
  ])
    assert.equal(ask(no).state, 'partly', no);
  for (const yes of [
    'Will obtain a Bachelor’s degree between December 2028 and June 2029.',
    'Graduating in 2028 or later',
    'Pursuing a degree in Computer Science',
  ])
    assert.equal(ask(yes).state, 'have', yes);
});

const when = (description: string, more: { title?: string; terms?: string[]; lengths?: number[] } = {}) => {
  const f = readFacts({ title: 'Analyst Intern', locations: ['Toronto, ON'], list: 'a list', ...more, description });
  return [f.term?.value ?? null, f.length?.value ?? null];
};
test('the term is when a job starts, not when it ends', () => {
  for (const s of [
    'The internship is planned to start May/June 2027 and run full time (40 hours/week) to August/September 2027.',
    'You will start in May 2027 and finish at the end of August 2027.',
    'Work period: May 3, 2027, to August 27, 2027',
  ])
    assert.deepEqual(when(s), ['Summer 2027', '4 months'], s);
  assert.deepEqual(when('Contract period: January 5, 2027 - April 24, 2027'), ['Winter 2027', '4 months']);
  assert.deepEqual(when('Work dates: April 26, 2027 to August 20, 2027'), ['Summer 2027', '4 months']);
  assert.equal(when('The contract runs until September 2027.')[0], null);
});
test('a length is read from a start and an end date', () => {
  assert.deepEqual(when('• May 17, 2027 - December 17, 2027'), ['Summer 2027', '7 months']);
  assert.deepEqual(when('We build maps.', { title: 'Data Intern (May - December 2027)' }), ['Summer 2027', '8 months']);
  assert.deepEqual(when('8 Months: May 2027 to December 2027, and April 2027 is possible.'), [
    'Summer 2027',
    '8 months',
  ]);
  assert.equal(when('This is an eight-month term (May-December).')[1], '8 months');
  assert.deepEqual(when('Term: September 2027 – August 2028'), ['Fall 2027', '12 months']);
  assert.deepEqual(when('Durée : du 3 mai au 19 août 2027'), ['Summer 2027', '4 months']);
  assert.deepEqual(when('Start Date: 05/03/2027\nEnd Date: 12/17/2027'), ['Summer 2027', '8 months']);
  // The 5th of March or the 3rd of May: nobody can tell.
  assert.deepEqual(when('Start Date: 05/03/2027\nEnd Date: 08/06/2027'), [null, null]);
});
test('dates about something else are not the dates of the job', () => {
  for (const s of [
    'You will be graduating December 2027 to July 2028.',
    'We take applications for each role through the academic calendar (September - April).',
    'Posting period: January 5 to March 20, 2027',
    'This role may change, and you may go to August events.',
  ])
    assert.deepEqual(when(s), [null, null], s);
});
test('every length a post offers is kept', () => {
  assert.equal(when('Duration: 4, 8 or 12 months')[1], '4, 8, 12 months');
  assert.equal(when('This is an 8-16 month co-op.')[1], '8, 12, 16 months');
  assert.equal(when('This is a 4 or 16 month co-op.')[1], '4 or 16 months');
});
test('the post comes before the list of jobs, for the term and the length', () => {
  const list = { terms: ['Winter 2027'], lengths: [12] };
  assert.deepEqual(when('The job runs from May to August 2027.', list), ['Summer 2027', '4 months']);
  assert.deepEqual(when('You are available for 4 months starting May 2027.', list), ['Summer 2027', '4 months']);
  assert.equal(when('This role is open for Summer 2027 or Fall 2027.', list)[0], 'Summer 2027, Fall 2027');
  assert.deepEqual(when('We build maps.', list), ['Winter 2027', '12 months']);
});
test('a line with one bonus in it can still ask for something', () => {
  const must = (line: string) => requirementsIn(`Requirements\n\n- ${line}`)[0]!.must;
  assert.equal(must('Enrolled in a formal co-op program; earlier work experience is an asset.'), true);
  assert.equal(must('English is required, French is an asset'), true);
  assert.equal(must('Experience with SQL is an asset.'), false);
  assert.equal(must('Third year standing preferred'), false);
});
test('a list is found when each bullet sits on its own line, or its heading is worded another way', () => {
  const texts = (d: string) =>
    readFacts({ title: 'Intern', locations: [], description: d }).requirements.map((r) => r.text);
  const lines = ['Enrolled in a computer science degree', 'Strong writing skills'];
  const bullets = lines.map((l) => `• ${l}`).join('\n');
  assert.deepEqual(texts(`## WHAT YOU WILL BRING TO US:\n\n•\n${lines.join('\n\n•\n')}`), lines);
  assert.deepEqual(texts(`## WHAT MAKES YOU AN IDEAL INTERN?\n\n${bullets}`), lines);
  assert.deepEqual(texts(`On your resume, we ask that you demonstrate the following:\n\n${bullets}`), lines);
  assert.deepEqual(texts(`## What You’ll Do\n\n• Draw maps\n• Who You Are\n${bullets}`), lines);
  // What someone will do is still not asked of them.
  assert.deepEqual(texts('## RESPONSIBILITIES:\n\n•\nDraw maps in Python\n\n•\nTalk to people'), []);
});
test('the words shown for a deadline start at the deadline when a site ran two facts together', () => {
  const said = (s: string) => readFacts({ title: 'Intern', locations: [], description: s }).deadline;
  assert.deepEqual(said('Work Hours/Week: 37.5 Application Deadline: 01/15/2027'), {
    value: '2027-01-15',
    quote: 'Application Deadline: 01/15/2027',
  });
  const whole = 'Please send your transcript, and apply by January 15, 2027.';
  assert.equal(said(whole)?.quote, whole);
});
