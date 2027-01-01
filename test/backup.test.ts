// Can you back it up? Invented people only.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { normalizeProfile, type Draft } from '../src/resume/profile.ts';
import { questionsFor } from '../server/backup.ts';
import { takeDetail } from '../server/store.ts';
import { engine, listing } from './engine.ts';
import { SAM } from './people.ts';

const page = (projects: [string, string[]][], experience: [string, string[]][] = []): Draft => ({
  summary: '',
  skills: [],
  projects: projects.length ? [{ id: 'p1', bullets: projects.map(([text, sources]) => ({ text, sources })) }] : [],
  experience: experience.length
    ? [{ id: 'e1', bullets: experience.map(([text, sources]) => ({ text, sources })) }]
    : [],
});
const own = (id: string) =>
  [...SAM.projects, ...SAM.experience].flatMap((e) => e.bullets).find((b) => b.id === id)!.text;
const one = (text: string, sources: string[], main: string[] = []) =>
  questionsFor(page([[text, sources]]), SAM, main)[0];

test('a number is asked about by name', () => {
  const said: [string, string][] = [
    ['Built a web app that shows live bus times for 3 routes', 'How did you count 3 routes?'],
    ['Helped 100 customers a day', 'How did you count 100 customers a day?'],
    ['Trained two new cashiers on the till', 'How did you count two new cashiers?'],
    ['Served dozens of customers in the evening', 'How did you count dozens of customers?'],
    ['Cut load time by 40%', 'How did you measure 40%?'],
    ['Doubled the speed of the parser', 'How did you measure “doubled”?'],
    ['Raised $1,200 for the club', 'How did you work out $1,200?'],
    ['Finished the parser in 3 weeks', 'How do you know it was 3 weeks?'],
    ['Grew the list to 40', 'Where does 40 come from?'],
  ];

  for (const [line, question] of said) {
    const q = one(line, ['f1'])!;
    assert.equal(q.question, question, line);
    assert.ok(
      q.why.some((w) => w.rule === 'number'),
      line,
    );
  }
});
test('a year or a version isn’t a number to defend', () => {
  for (const line of ['Rebuilt the parser in 2026', 'Moved the parser to Python 3', 'Drew the parts in Civil 3D']) {
    const p = normalizeProfile({ ...SAM, projects: [{ ...SAM.projects[0]!, bullets: [{ id: 'f1', text: line }] }] });
    assert.deepEqual(questionsFor(page([[line, ['f1']]]), p, []), [], line);
  }
});
test('a skill is asked about only when this job needs it and the line names it', () => {
  const q = one(own('f2'), ['f2'], ['PostgreSQL'])!;

  assert.equal(q.question, 'What did you use PostgreSQL for in Bus Tracker?');
  assert.deepEqual(
    q.why.map((w) => w.rule),
    ['skill'],
  );
  assert.equal(one(own('f2'), ['f2'], ['Docker']), undefined);
  assert.equal(
    questionsFor(page([], [[own('f4'), ['f4']]]), SAM, ['Excel'])[0]!.question,
    'What did you use Excel for at Corner Grocer?',
  );
});
test('a reworded line is asked about the word that isn’t mine, and carries my own words', () => {
  const q = one('Streamlined trip history in PostgreSQL', ['f2'])!;

  assert.equal(q.question, 'Your own line doesn’t say “streamlined”. What did you do, exactly?');
  assert.deepEqual(q.original, [own('f2')]);
  assert.deepEqual(q.back, [{ text: own('f2'), sources: ['f2'] }]);
  assert.equal(one('Wrote unit tests for the parser', ['f2'])!.question, 'What was your part in Bus Tracker?');
});
test('my own plain words are never questioned', () => {
  const p = normalizeProfile({
    ...SAM,
    projects: [{ ...SAM.projects[0]!, bullets: [{ id: 'f1', text: 'Drew the bus map by hand.' }] }],
  });

  assert.deepEqual(questionsFor(page([['Drew the bus map  by hand', ['f1']]]), p, ['Python']), []);
});
test('it picks the three riskiest, and a line my facts can’t support comes first', () => {
  const d = page(
    [
      ['Wrote unit tests for the parser', ['f2']],
      ['Built a Python web app with live bus times for 3 routes', ['f1']],
      ['Built a web app that shows live bus times for 900 routes', ['f1']],
    ],
    [
      [own('f4'), ['f4']],
      ['Helped 100 customers a day', ['f3']],
    ],
  );

  assert.deepEqual(
    questionsFor(d, SAM, ['Python']).map((q) => q.question),
    ['How did you count 900 routes?', 'How did you count 3 routes?', 'How did you count 100 customers a day?'],
  );
});
test('putting my line back never says the same thing twice', () => {
  const d = page(
    [],
    [
      [own('f3'), ['f3']],
      ['Trained 2 new cashiers', ['f3']],
    ],
  );

  const split = questionsFor(d, SAM, []).find((q) => q.line === 'Trained 2 new cashiers')!;

  assert.deepEqual(split.original, [own('f3')]);
  assert.deepEqual(split.back, [], 'it’s already on the page, so this line just goes');
  assert.equal(questionsFor(d, SAM, []).find((q) => q.line === own('f3'))!.back, null, 'it’s already my wording');
});
test('the same resume always gives the same questions, three at most, each about a real line', async () => {
  const facts = [...SAM.projects, ...SAM.experience].flatMap((e) => e.bullets),
    bullet = fc.record({
      text: fc.oneof(
        fc.constantFrom(...facts.map((f) => f.text), 'Doubled sales', 'Used Excel for 40 stores', '3', '%', ''),
        fc.string({ maxLength: 60 }),
      ),
      sources: fc.subarray([...facts.map((f) => f.id), 'f99']),
    });
  await fc.assert(
    fc.asyncProperty(
      fc.array(bullet, { maxLength: 6 }),
      fc.array(bullet, { maxLength: 6 }),
      fc.subarray(['Python', 'Excel', 'SQL']),
      async (a, b, main) => {
        const d = page(
          a.map((x) => [x.text, x.sources]),
          b.map((x) => [x.text, x.sources]),
        );

        const asked = questionsFor(d, SAM, main);

        assert.deepEqual(questionsFor(structuredClone(d), structuredClone(SAM), [...main].reverse()), asked);
        assert.ok(asked.length <= 3);
        assert.equal(new Set(asked.map((q) => q.key)).size, asked.length);
        for (const q of asked) {
          const at = [...d.projects, ...d.experience].find((e) => e.id === q.entry)!.bullets[q.at]!;
          assert.equal(q.line, at.text);
          assert.ok(q.why.length && q.question.endsWith('?'));
          for (const x of q.back ?? []) assert.ok(facts.some((f) => f.text === x.text && x.sources[0] === f.id));
        }
      },
    ),
  );
});

const POST = `Requirements\n• Python and SQL\n• Nice to have: Excel\n${'We build tools that help cities run buses on time. '.repeat(8)}`;
const DRAFT = page(
  [['Built a Python and Flask web app that shows live bus times for 3 routes', ['f1']]],
  [[own('f4'), ['f4']]],
);
async function sam(t: test.TestContext) {
  const e = await engine(t);
  await e.scan([listing(1), listing(2)]);
  await takeDetail(e.db, 1, POST, e.now());
  const a = await e.person('sam');
  await a('PUT', '/profile', { profile: SAM, version: 0 });
  assert.equal((await a('PUT', '/jobs/1/resume', { ...DRAFT, version: new Date().toISOString() })).status, 404);
  const [u] = await e.db.q<{ id: string }>('SELECT id FROM users');
  await e.db.q('INSERT INTO resumes (user_id, job_id, draft, profile, updated_at) VALUES ($1, 1, $2, $3, now())', [
    u!.id,
    JSON.stringify({ draft: DRAFT, cut: 0 }),
    JSON.stringify(SAM),
  ]);
  return { e, a };
}
test('I answer in my own words, and it’s kept as a note I can read and delete', async (t) => {
  const { e, a } = await sam(t),
    [q] = (await a('GET', '/jobs/1/questions')).data.questions;
  assert.equal(q.question, 'How did you count 3 routes?');
  assert.deepEqual([q.answer, q.skipped, q.where], [null, false, 'Bus Tracker']);

  const saved = await a('PUT', '/jobs/1/questions', { key: q.key, answer: ' I picked the 3 routes near campus. ' });

  assert.equal(saved.status, 200);
  assert.equal(saved.data.answer, 'I picked the 3 routes near campus.');
  const { questions, notes } = (await a('GET', '/jobs/1/questions')).data;
  assert.equal(questions[0].answer, 'I picked the 3 routes near campus.');
  assert.deepEqual(
    notes.map((n: any) => [n.question, n.line, n.answer]),
    [['How did you count 3 routes?', DRAFT.projects[0]!.bullets[0]!.text, 'I picked the 3 routes near campus.']],
  );
  assert.match(JSON.stringify((await a('GET', '/account/data')).data.interviewNotes), /routes near campus/);
  assert.equal((await a('DELETE', `/jobs/1/questions/${notes[0].id}`)).status, 200);
  assert.deepEqual((await a('GET', '/jobs/1/questions')).data.notes, []);
  assert.equal((await e.db.q('SELECT * FROM notes')).length, 0);
  assert.equal(e.model.asked.length, 0, 'questions are made by rules');
});
test('a skill that is only nice to have is no reason to question a line', async (t) => {
  const { a } = await sam(t);

  const { questions } = (await a('GET', '/jobs/1/questions')).data;

  assert.deepEqual(
    questions.map((q: any) => [q.where, q.why.map((w: any) => w.rule)]),
    [['Bus Tracker', ['number', 'reworded', 'skill']]],
    'Python is needed, and Excel is a bonus',
  );
});
test('an answer joins my facts only when I say so', async (t) => {
  const { a } = await sam(t),
    [q] = (await a('GET', '/jobs/1/questions')).data.questions,
    answer = 'Picked the 3 busiest routes near campus.';
  await a('PUT', '/jobs/1/questions', { key: q.key, answer });
  const before = (await a('GET', '/profile')).data;
  assert.equal(before.version, 1);
  assert.deepEqual(before.profile, SAM);

  assert.equal((await a('POST', '/profile/lines', { entry: q.entry, text: answer })).status, 200);

  assert.equal((await a('GET', '/profile')).data.profile.projects[0].bullets.at(-1).text, answer);
});
test('skipping is fine, a skip isn’t a note, and I can still download or put my line back', async (t) => {
  const { a } = await sam(t),
    [q] = (await a('GET', '/jobs/1/questions')).data.questions;
  assert.equal((await a('GET', '/jobs/1/resume/pdf')).status, 200, 'unanswered');

  const skipped = (await a('PUT', '/jobs/1/questions', { key: q.key, answer: null })).data;

  assert.deepEqual([skipped.answer, skipped.skipped], [null, true]);
  assert.deepEqual((await a('GET', '/jobs/1/questions')).data.notes, []);
  assert.equal((await a('GET', '/jobs/1/resume/pdf')).status, 200, 'skipped');
  const { draft, version } = (await a('GET', '/jobs/1/resume')).data.resume;
  draft.projects.find((e: any) => e.id === skipped.entry).bullets.splice(skipped.at, 1, ...skipped.back);
  assert.deepEqual((await a('PUT', '/jobs/1/resume', { ...draft, version })).data.warnings, []);
  const [now] = (await a('GET', '/jobs/1/questions')).data.questions;
  assert.equal(now.line, own('f1'));
  assert.deepEqual([now.back, now.skipped], [null, false], 'my own line is a new line to talk about');
});
test('a note outlives the line it was about, but an answer can’t be given to a line that’s gone', async (t) => {
  const { a } = await sam(t),
    [q] = (await a('GET', '/jobs/1/questions')).data.questions;
  await a('PUT', '/jobs/1/questions', { key: q.key, answer: 'I counted them.' });

  const { version } = (await a('GET', '/jobs/1/resume')).data.resume;
  await a('PUT', '/jobs/1/resume', { ...page([[own('f1'), ['f1']]], [[own('f4'), ['f4']]]), version });

  assert.equal((await a('GET', '/jobs/1/questions')).data.notes.length, 1);
  assert.equal((await a('PUT', '/jobs/1/questions', { key: q.key, answer: 'Again' })).status, 404);
});
test('no resume means no questions, and nobody sees anyone else’s', async (t) => {
  const { e, a } = await sam(t),
    b = await e.person('bo'),
    [q] = (await a('GET', '/jobs/1/questions')).data.questions;
  await a('PUT', '/jobs/1/questions', { key: q.key, answer: 'Mine alone' });
  const [note] = (await a('GET', '/jobs/1/questions')).data.notes;

  assert.deepEqual((await a('GET', '/jobs/2/questions')).data, { questions: [], notes: [] });
  assert.deepEqual((await b('GET', '/jobs/1/questions')).data, { questions: [], notes: [] });
  assert.equal((await b('PUT', '/jobs/1/questions', { key: q.key, answer: 'x' })).status, 404);
  await b('DELETE', `/jobs/1/questions/${note.id}`);
  assert.equal((await a('GET', '/jobs/1/questions')).data.notes.length, 1);
  for (const [method, path] of [
    ['GET', '/jobs/1/questions'],
    ['PUT', '/jobs/1/questions'],
    ['DELETE', `/jobs/1/questions/${note.id}`],
  ] as const)
    assert.equal(
      (await e.browser()(method, path, method === 'PUT' ? { key: q.key, answer: 'x' } : undefined)).status,
      401,
    );
  for (const answer of ['', '   ', 'x'.repeat(1001)])
    assert.equal((await a('PUT', '/jobs/1/questions', { key: q.key, answer })).status, 400);
});
