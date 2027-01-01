import test from 'node:test';
import assert from 'node:assert/strict';
import { fileText } from '../src/resume/extract.ts';
import { takeDetail } from '../server/store.ts';
import { judge } from '../server/letter.ts';
import { engine, listing } from './engine.ts';
import { SAM, SAM_DRAFT, SAM_LETTER } from './people.ts';

const POST = `Requirements\n• Python and SQL\n• Experience with Kubernetes\n${'We build tools that help cities run buses on time. '.repeat(8)}`;
const ready = async (t: Parameters<typeof engine>[0]) => {
  const e = await engine(t);
  await e.scan([listing(1), listing(2)]);
  await takeDetail(e.db, 1, POST, e.now());
  const a = await e.person('sam');
  await a('PUT', '/profile', { profile: SAM, version: 0 });
  e.model.answers = { resume: SAM_DRAFT, letter: SAM_LETTER };
  return { ...e, a };
};
test('one press makes a one page PDF where every line traces back', async (t) => {
  const { a, desk, browser, db } = await ready(t);
  assert.equal((await a('POST', '/jobs/1/resume')).status, 202);
  await desk.idle();
  const { resume, work } = (await a('GET', '/jobs/1/resume')).data;
  assert.equal(work.state, 'done');
  assert.deepEqual(resume.warnings, []);
  assert.ok(resume.draft.projects[0].bullets.every((b: { sources: string[] }) => b.sources.length));
  const pdf = await a('GET', '/jobs/1/resume/pdf');
  assert.match(pdf.headers.get('content-disposition')!, /Sam Rivera - Company 1 - Resume\.pdf/);
  const text = await fileText(new Uint8Array(pdf.data));
  assert.ok(text.includes('live bus times for 3 routes'));
  assert.equal((pdf.data.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length, 1);
  assert.equal((await db.q('SELECT stage FROM applications')).length, 1, 'the job is saved too');
  const other = await browser();
  assert.equal((await other('GET', '/jobs/1/resume/pdf')).status, 404);
  assert.equal((await other('POST', '/jobs/1/resume')).status, 401);
});
test('invented claims never reach the resume', async (t) => {
  const { a, desk, model } = await ready(t);
  model.answers.resume = {
    ...SAM_DRAFT,
    summary: 'Kubernetes expert with 5 years at Google',
    skills: [{ group: 'Tools', items: ['Kubernetes'] }],
    projects: [{ id: 'p1', bullets: [{ text: 'Led a team of 8 to deploy a Kubernetes platform', sources: ['f1'] }] }],
  };
  await a('POST', '/jobs/1/resume');
  await desk.idle();
  const said = JSON.stringify((await a('GET', '/jobs/1/resume')).data.resume.draft);
  for (const lie of ['Kubernetes', 'Google', 'team of 8']) assert.ok(!said.includes(lie), lie);
  assert.ok(said.includes('Built a web app in Python and Flask'), 'my own line is used instead');
});
test('my edits are kept, warned about when they go past my facts, and can’t take over other parts', async (t) => {
  const { a, desk } = await ready(t);
  assert.equal((await a('PUT', '/jobs/1/resume', { ...SAM_DRAFT, version: new Date().toISOString() })).status, 404);
  await a('POST', '/jobs/1/resume');
  await desk.idle();
  const mine = structuredClone(SAM_DRAFT);
  mine.projects[0]!.bullets[0]!.text = 'Built it with Kubernetes';
  const at = async () => (await a('GET', '/jobs/1/resume')).data.resume.version,
    version = await at();
  const r = await a('PUT', '/jobs/1/resume', { ...mine, version });
  assert.equal(r.status, 200);
  assert.equal(r.data.warnings[0].where, 'p1.0');
  assert.equal(
    (await a('GET', '/jobs/1/resume')).data.resume.draft.projects[0].bullets[0].text,
    'Built it with Kubernetes',
  );
  assert.equal(r.data.version, await at());
  assert.equal((await a('PUT', '/jobs/1/resume', { ...SAM_DRAFT, version })).status, 409, 'a newer one is there');
  assert.equal(
    (await a('GET', '/jobs/1/resume')).data.resume.draft.projects[0].bullets[0].text,
    'Built it with Kubernetes',
    'and it is still there',
  );
  assert.equal(
    (await a('PUT', '/jobs/1/resume', { ...mine, version: await at(), projects: [{ id: 'p77', bullets: [] }] })).status,
    400,
  );
  const html = structuredClone(SAM_DRAFT);
  html.projects[0]!.bullets[0]!.text = '<script>alert(1)</script>';
  await a('PUT', '/jobs/1/resume', { ...html, version: await at() });
  const page = await a('GET', '/jobs/1/resume/preview');
  assert.ok(!page.data.toString().includes('<script'));
  assert.match(page.headers.get('content-security-policy')!, /sandbox/);
});
test('it says why when it can’t write', async (t) => {
  const { a, person, desk, model } = await ready(t);
  assert.equal((await a('POST', '/jobs/2/resume')).status, 409, 'the post was never read');
  assert.equal((await a('POST', '/jobs/99/resume')).status, 404);
  assert.match((await (await person('new'))('POST', '/jobs/1/resume')).data.problem, /Add your resume/);
  model.fail = new Error('boom');
  await a('POST', '/jobs/1/letter');
  await desk.idle();
  assert.match((await a('GET', '/jobs/1/letter')).data.work.problem, /try again/);
});
test('a letter keeps only sentences it can back up', async (t) => {
  const { a, desk, model } = await ready(t);
  const bad = structuredClone(SAM_LETTER);
  bad.paragraphs[1]!.sentences.push(
    { text: 'I ran Kubernetes clusters for 40 people.', about: 'me', sources: ['f1'] },
    { text: 'I have deep experience in Kubernetes.', about: 'them', sources: [] },
  );
  model.answers.letter = bad;
  await a('POST', '/jobs/1/letter');
  await desk.idle();
  const { letter, version } = (await a('GET', '/jobs/1/letter')).data,
    words = { greeting: 'Hello,', paragraphs: ['My own words.'], closing: 'Bye,', version };
  assert.ok(!JSON.stringify(letter.paragraphs).includes('Kubernetes'));
  assert.deepEqual(letter.proof[0].from, [SAM.projects[0]!.bullets[0]!.text]);
  assert.equal((await a('PUT', '/jobs/1/letter', words)).status, 200);
  assert.equal((await a('PUT', '/jobs/1/letter', { ...words, closing: 'Later,' })).status, 409);
  const text = await fileText(new Uint8Array((await a('GET', '/jobs/1/letter/pdf')).data));
  assert.match(text, /My own words/);
  const job = { company: 'Company 1', title: 'Kubernetes Intern', description: POST };
  assert.ok(judge({ text: 'I used Kubernetes in class.', about: 'me', sources: ['f1'] }, SAM, job).length);
  assert.deepEqual(
    judge({ text: 'I’m proud that I built a web app in Python.', about: 'me', sources: ['f1'] }, SAM, job),
    [],
  );
  assert.ok(judge({ text: 'Company 1 helps cities.', about: 'them', sources: [] }, SAM, job).length === 0);
});
