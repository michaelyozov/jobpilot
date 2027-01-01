// Nothing typed is lost, on any page, in any order. Invented people only.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { accessible, site } from './site.ts';
import { SAM, SAM_DRAFT } from './people.ts';

const [BUS, TRIPS] = SAM.projects[0]!.bullets.map((b) => b.text) as [string, string],
  HELPED = SAM.experience[0]!.bullets[0]!.text,
  DRAFT = {
    ...SAM_DRAFT,
    projects: [
      {
        id: 'p1',
        bullets: [
          { text: BUS, sources: ['f1'] },
          { text: TRIPS, sources: ['f2'] },
        ],
      },
    ],
    experience: [{ id: 'e1', bullets: [{ text: HELPED, sources: ['f3'] }] }],
  },
  LETTER = {
    greeting: 'Dear Maple Robotics,',
    paragraphs: ['I would like to join Maple Robotics.'],
    closing: 'Thank you,',
    proof: [],
  };
async function ready(t: TestContext, size = { width: 1440, height: 900 }) {
  const s = await site(t),
    p = await s.open('/', size);
  await s.signUp(p, 'sam');
  const [u] = await s.db.q<{ id: string }>('SELECT id FROM users');
  await s.db.as(u!.id, async (q) => {
    await q('INSERT INTO profiles (user_id, profile) VALUES ($1, $2)', [u!.id, JSON.stringify(SAM)]);
    await q('INSERT INTO resumes (user_id, job_id, draft, profile, updated_at) VALUES ($1, 1, $2, $3, now())', [
      u!.id,
      JSON.stringify({ draft: DRAFT, cut: 0, warnings: [] }),
      JSON.stringify(SAM),
    ]);
    await q('INSERT INTO letters (user_id, job_id, letter, profile, updated_at) VALUES ($1, 1, $2, $3, now())', [
      u!.id,
      JSON.stringify(LETTER),
      JSON.stringify(SAM),
    ]);
  });
  const line = async () =>
    (
      await s.db.as(u!.id, (q) => q<{ draft: { draft: typeof SAM_DRAFT } }>('SELECT draft FROM resumes'))
    )[0]!.draft.draft.projects[0]!.bullets.map((b) => b.text);
  /** Closing or reloading with unsaved words asks first. Here the answer is always yes, leave. */
  const second = async () => {
    const q = await p.context().newPage();
    q.setDefaultTimeout(8000);
    return q;
  };
  p.on('dialog', (d) => void d.accept());
  const problems = () => s.problems.filter((x) => !/ERR_FAILED/.test(x));
  return { ...s, p, line, second, real: problems };
}
const words = (p: Page, name: string) => p.getByRole('textbox', { name, exact: true }),
  saved = (p: Page) => p.getByRole('status').getByText('Saved', { exact: true }).waitFor(),
  offline = (p: Page, what: string) =>
    p.route(`**/api/${what}`, (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));

test('my resume: words typed but not saved are still there after Jobs, a reload and a closed tab', async (t) => {
  const s = await ready(t),
    { p } = s,
    city = (q: Page) => q.getByLabel('Where you live');
  await p.goto(`${s.url}/resume`);
  await city(p).fill('Guelph, ON');
  await p.getByRole('link', { name: 'Jobs', exact: true }).first().click();
  await p.waitForURL(/\/jobs/);
  await p.getByRole('link', { name: 'Resume', exact: true }).first().click();
  await p.getByText('These changes were typed earlier and aren’t saved yet').waitFor();
  assert.equal(await city(p).inputValue(), 'Guelph, ON');
  assert.deepEqual(await accessible(p), []);
  await p.reload();
  await p.getByText('aren’t saved yet').waitFor();
  assert.equal(await city(p).inputValue(), 'Guelph, ON');
  const q = await s.second();
  await p.close();
  await q.goto(`${s.url}/resume`);
  await q.getByText('aren’t saved yet').waitFor();
  await q.getByRole('button', { name: 'Throw them away' }).click();
  assert.equal(await city(q).inputValue(), SAM.contact.location);
  await q.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await city(q).inputValue(), 'Guelph, ON');
  await q.getByRole('button', { name: 'Save changes' }).click();
  await q.getByText('aren’t saved yet').waitFor({ state: 'detached' });
  await q.reload();
  await city(q).waitFor();
  assert.equal(await city(q).inputValue(), 'Guelph, ON');
  assert.equal(await q.getByText('aren’t saved yet').count(), 0);
  assert.deepEqual(s.problems, []);
});

test('two windows: the later save never wipes the earlier one, and I can keep either', async (t) => {
  const s = await ready(t),
    { p } = s,
    q = await s.second(),
    first = 'Bus Tracker, line 1';
  await p.goto(`${s.url}/write/1`);
  await q.goto(`${s.url}/write/1`);
  await words(p, first).fill('Built a web app in Python');
  await saved(p);
  await p.waitForTimeout(1200);
  assert.equal((await s.line())[0], 'Built a web app in Python');
  await words(q, first).fill('Built a web app in Flask');
  const ask = q.getByRole('alert').filter({ hasText: 'You also changed this resume in another window' });
  await ask.waitFor();
  assert.equal((await s.line())[0], 'Built a web app in Python', 'the first one is safe');
  assert.equal(await words(q, first).textContent(), 'Built a web app in Flask', 'and so is this one');
  // Short lines sit as close as in the PDF on a wide screen, which is under 24 px.
  assert.deepEqual(
    (await accessible(q)).filter((x) => !x.startsWith('target-size: span[data-end')),
    [],
  );
  await q.getByRole('button', { name: 'Use the other one' }).click();
  await ask.waitFor({ state: 'detached' });
  assert.equal(await words(q, first).textContent(), 'Built a web app in Python');
  await q.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await words(q, first).textContent(), 'Built a web app in Flask');
  await q.waitForTimeout(1200);
  await saved(q);
  assert.equal((await s.line())[0], 'Built a web app in Flask');

  await words(p, first).fill('Built a web app for 3 routes');
  await p.getByRole('button', { name: 'Keep this one' }).click();
  await p.getByText('This one is saved').waitFor();
  assert.equal((await s.line())[0], 'Built a web app for 3 routes');
  assert.deepEqual(s.problems, []);
});

test('two windows with one letter ask too, and the one on my resume page does', async (t) => {
  const s = await ready(t),
    { p } = s,
    q = await s.second();
  for (const x of [p, q]) await x.goto(`${s.url}/write/1?letter=1`);
  await words(p, 'Greeting').fill('Hello Maple,');
  await p.waitForTimeout(1200);
  await saved(p);
  await words(q, 'Greeting').fill('Hi Maple,');
  await q.getByText('You also changed this letter in another window').waitFor();
  assert.equal(await words(q, 'Greeting').textContent(), 'Hi Maple,');
  await q.getByRole('button', { name: 'Keep this one' }).click();
  await q.getByText('This one is saved').waitFor();

  for (const x of [p, q]) await x.goto(`${s.url}/resume`);
  await p.getByLabel('Where you live').fill('Guelph, ON');
  await p.getByRole('button', { name: 'Save changes' }).click();
  await p.getByRole('button', { name: 'Save changes' }).and(p.locator(':disabled')).waitFor();
  await q.getByLabel('Where you live').fill('Ottawa, ON');
  await q.getByRole('button', { name: 'Save changes' }).click();
  await q.getByText('Your resume was also changed in another window').waitFor();
  assert.equal(await q.getByLabel('Where you live').inputValue(), 'Ottawa, ON');
  await q.getByRole('button', { name: 'Keep this one' }).click();
  await q.getByText('Your resume was also changed').waitFor({ state: 'detached' });
  await q.reload();
  assert.equal(await q.getByLabel('Where you live').inputValue(), 'Ottawa, ON');
  assert.deepEqual(s.problems, []);
});

test('after a failed save, the words come back on the next visit, and signing out clears them', async (t) => {
  const s = await ready(t),
    { p } = s,
    first = words(p, 'Bus Tracker, line 1');
  await p.goto(`${s.url}/write/1`);
  await offline(p, 'jobs/1/resume');
  await first.fill('Built a web app in Flask');
  await p.getByText('Not saved. Can’t reach Workterm').waitFor();
  await p.goto(`${s.url}/jobs/1`);
  await p.unroute('**/api/jobs/1/resume');
  await p.goto(`${s.url}/write/1`);
  await p.getByText('Changes that weren’t saved are back').waitFor();
  assert.equal(await first.textContent(), 'Built a web app in Flask');
  await p.waitForTimeout(1200);
  await saved(p);
  assert.equal((await s.line())[0], 'Built a web app in Flask');

  await offline(p, 'jobs/1/resume');
  await first.fill('Built a web app in Python');
  await p.getByText('Not saved. Can’t reach').waitFor();
  const kept = () => p.evaluate(() => JSON.stringify(localStorage).includes('Built a web app in Python'));
  assert.ok(await kept());
  await p.goto(`${s.url}/settings`);
  await p.getByRole('button', { name: 'Sign out' }).click();
  await p.waitForURL((u) => u.pathname === '/');
  assert.ok(!(await kept()));
  assert.deepEqual(s.real(), []);
});

test('undo works after I leave the page, and after I come back to it', async (t) => {
  const s = await ready(t),
    { p } = s,
    out = async () => {
      await words(p, 'Bus Tracker, line 1').click();
      await p.getByRole('button', { name: 'Take it out' }).click();
      await p.getByText('Line taken out').waitFor();
    };
  await p.goto(`${s.url}/write/1`);
  await out();
  await p.getByRole('link', { name: 'Jobs', exact: true }).first().click();
  await p.waitForURL(/\/jobs/);
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByText('It’s back').waitFor();
  assert.deepEqual(await s.line(), [BUS, TRIPS]);

  await p.goto(`${s.url}/write/1`);
  await out();
  await p.getByRole('link', { name: 'Cover letter' }).click();
  await words(p, 'Greeting').waitFor();
  await p.getByRole('link', { name: 'Resume', exact: true }).last().click();
  await words(p, 'Cashier, line 1').waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  await words(p, 'Bus Tracker, line 2').waitFor();
  assert.equal(await words(p, 'Bus Tracker, line 1').textContent(), BUS);
  await p.waitForTimeout(1200);
  await saved(p);
  assert.deepEqual(await s.line(), [BUS, TRIPS]);
  assert.deepEqual(s.problems, []);
});

test('proof stays with the words it was attached to, until I say it still fits', async (t) => {
  const s = await ready(t, { width: 390, height: 844 }),
    { p } = s;
  await p.goto(`${s.url}/write/1`);
  await p.evaluate(async () => {
    const send = (method: string, url: string, body: object) =>
      fetch(`/api${url}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    for (const label of ['The bus tracker', 'My notes'])
      await send('POST', '/proofs', { fact: 'f1', kind: 'code', label, url: 'https://example.com/bus' });
    const { profile, version } = await (await fetch('/api/profile')).json();
    profile.projects[0].bullets[0].text = 'Built a bus map for 5 routes';
    await send('PUT', '/profile', { profile, version });
  });
  await p.reload();
  await words(p, 'Bus Tracker, line 1').click();
  const note = p.getByRole('group', { name: 'About this line' });
  await note.getByText('You changed this line since').first().waitFor();
  assert.equal(await note.getByRole('link', { name: 'The bus tracker' }).count(), 0, 'not as this line’s proof');
  await p.getByRole('link', { name: 'Proof page' }).click();
  await p.getByText('You changed this line since').first().waitFor();
  assert.equal(await p.getByRole('checkbox').count(), 0);
  assert.deepEqual(await accessible(p), []);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.getByRole('button', { name: 'It still shows this' }).first().click();
  await p.getByRole('checkbox', { name: 'The bus tracker' }).waitFor();
  await p.getByRole('button', { name: 'Remove My notes' }).click();
  await p.getByText('You changed this line since').waitFor({ state: 'detached' });
  const now = await p.evaluate(async () => (await fetch('/api/proofs')).json());
  assert.deepEqual(
    now.map((x: any) => [x.label, x.said, x.moved]),
    [['The bus tracker', 'Built a bus map for 5 routes', false]],
  );
  assert.deepEqual(s.problems, []);
});
