// Can you back it up? Invented people only.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { accessible, site } from './site.ts';
import { SAM, SAM_DRAFT } from './people.ts';

const [BUS, TRIPS] = SAM.projects[0]!.bullets.map((b) => b.text) as [string, string],
  [HELPED, STOCK] = SAM.experience[0]!.bullets.map((b) => b.text) as [string, string],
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
    experience: [
      {
        id: 'e1',
        bullets: [
          { text: HELPED, sources: ['f3'] },
          { text: 'Tracked stock counts in Excel', sources: ['f4'] },
        ],
      },
    ],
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
  });
  const lines = async () =>
    (await s.db.as(u!.id, (q) => q<{ profile: typeof SAM }>('SELECT profile FROM profiles')))[0]!.profile.projects[0]!
      .bullets;
  return { ...s, p, lines, ask: p.getByRole('region', { name: 'An interviewer may ask about this' }) };
}

test('a question is answered beside its line, kept as a note, edited, deleted, and never holds up the PDF', async (t) => {
  const s = await ready(t),
    { p, ask } = s;
  await p.goto(`${s.url}/write/1`);
  // Nothing but reading the reworded line comes before the file.
  await p.getByRole('button', { name: 'Read the new line' }).click();
  await p.getByRole('button', { name: 'Keep the new line' }).click();
  await p.getByRole('button', { name: 'Download PDF' }).waitFor();
  const offer = p.getByRole('button', { name: /^Be ready to explain 3 lines/ });
  await offer.waitFor();
  const heights = await p
    .locator('.cv .cv-pair')
    .evaluateAll((all) => all.map((e) => e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).fontSize)));
  for (const h of heights) assert.ok(h < 1.5, 'no empty line under a title, as in the PDF');

  await p.getByRole('textbox', { name: 'Bus Tracker, line 1' }).click();
  await ask.getByText('It has a number in it: 3 routes.').waitFor();
  const box = ask.getByRole('textbox', { name: 'How did you count 3 routes?' });
  await box.fill('I picked the routes I ride');
  await p.getByRole('textbox', { name: 'Cashier, line 1' }).click();
  await p.getByRole('textbox', { name: 'Bus Tracker, line 1' }).click();
  assert.equal(await box.inputValue(), 'I picked the routes I ride', 'going away loses nothing');
  await p.route('**/api/jobs/1/questions', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
  await ask.getByRole('button', { name: 'Save my answer' }).click();
  await ask.getByRole('alert').getByText('Not saved. Can’t reach Workterm').waitFor();
  assert.equal(await box.inputValue(), 'I picked the routes I ride');
  await p.unroute('**/api/jobs/1/questions');
  await ask.getByRole('button', { name: 'Save my answer' }).click();
  await ask.getByText('Your interview note. Only you see it.').waitFor();
  // On a wide screen short lines sit as close as they do in the PDF, under 24 px apart. On a phone they are spread out.
  assert.deepEqual(
    (await accessible(p)).filter((x) => !/^target-size: (?:span\[data-end="[^"]+"\](?: \| )?)+$/.test(x)),
    [],
  );
  assert.equal((await s.lines()).length, 2, 'an answer never joins the resume by itself');

  await ask.getByRole('button', { name: 'Add it to my resume too' }).click();
  await ask.getByText('This is also a line on your resume').waitFor();
  await p.getByText('Added to your resume').waitFor();
  assert.equal((await s.lines()).at(-1)!.text, 'I picked the routes I ride');

  await p.getByRole('textbox', { name: 'Cashier, line 1' }).click();
  await ask.getByRole('button', { name: 'Skip' }).click();
  await ask.getByText('You skipped this one').waitFor();
  await p.getByRole('button', { name: 'Be ready to explain one line' }).waitFor();

  await p.getByRole('link', { name: 'Interview notes' }).click();
  await p.getByRole('heading', { name: 'Your interview notes' }).waitFor();
  const notes = p.getByRole('region', { name: 'Interview notes' });
  await notes.getByRole('button', { name: 'Change my answer' }).click();
  await notes.getByRole('textbox').fill('The 3 I ride to school');
  await notes.getByRole('button', { name: 'Save my answer' }).click();
  await notes.getByText('The 3 I ride to school').waitFor();
  await notes.getByRole('button', { name: 'Delete my answer' }).click();
  await notes.getByText('Nothing here yet').waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  await notes.getByText('The 3 I ride to school').waitFor();
  assert.deepEqual(
    s.problems.filter((x) => !/ERR_FAILED/.test(x)),
    [],
  );
});

test('one button puts my own words back, and undo brings the line back', async (t) => {
  const s = await ready(t),
    { p, ask } = s,
    line = p.getByRole('textbox', { name: 'Cashier, line 2' });
  await p.goto(`${s.url}/write/1`);
  await p.getByRole('button', { name: 'Read the new line' }).click();
  await p.getByRole('button', { name: 'Keep the new line' }).click();
  await line.click();
  await ask.getByText('It isn’t worded the way you wrote it.').waitFor();
  await p.getByRole('button', { name: 'Use my words' }).click();
  assert.equal(await line.textContent(), STOCK);
  await p.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await line.textContent(), 'Tracked stock counts in Excel');
  await p.getByRole('status').getByText('Saved', { exact: true }).waitFor();
  assert.deepEqual(s.problems, []);
});

test('the PDF is offered when the questions can’t load', async (t) => {
  const s = await ready(t),
    { p, ask } = s;
  await p.route('**/api/jobs/1/questions', (r) => r.abort());
  await p.goto(`${s.url}/write/1`);
  await p.getByRole('button', { name: 'Read the new line' }).click();
  await p.getByRole('button', { name: 'Keep the new line' }).click();
  const [f] = await Promise.all([
    p.waitForEvent('download', { timeout: 25_000 }),
    p.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  assert.match(f.suggestedFilename(), /Sam Rivera/);
  assert.equal(await ask.count(), 0);
});

test('questions and notes fit a phone in every design, light and dark', async (t) => {
  const s = await ready(t, { width: 390, height: 844 }),
    { p, ask } = s;
  await p.goto(`${s.url}/write/1`);
  await p.evaluate(async () => {
    const { questions } = await (await fetch('/api/jobs/1/questions')).json();
    await fetch('/api/jobs/1/questions', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: questions[0].key, answer: `I counted ${'x'.repeat(200)}` }),
    });
  });
  for (const design of ['daylight', 'timetable', 'evening'])
    for (const mode of ['light', 'dark']) {
      await p
        .context()
        .addCookies(Object.entries({ design, mode }).map(([name, value]) => ({ name, value, url: s.url })));
      for (const path of ['/write/1', '/write/1?notes=1']) {
        await p.goto(s.url + path);
        if (path === '/write/1') {
          await p.getByRole('textbox', { name: 'Cashier, line 1' }).click();
          await ask.waitFor();
          await ask.evaluate((e) => e.scrollIntoView({ block: 'center' }));
        } else await p.getByText('I counted').waitFor();
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} ${design}`);
        assert.deepEqual(await accessible(p), [], `${path}, ${design}, ${mode}`);
      }
    }
  assert.deepEqual(s.problems, []);
});
