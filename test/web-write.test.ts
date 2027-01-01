import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import type { Profile } from '../src/resume/profile.ts';
import { fileText } from '../src/resume/extract.ts';
import { accessible, site } from './site.ts';
import { SAM, SAM_DRAFT, SAM_LETTER } from './people.ts';

/** Two reworded lines, and a letter that opens with this job. */
const DRAFT = {
    ...SAM_DRAFT,
    experience: [{ id: 'e1', bullets: [{ text: 'Helped 100 customers a day', sources: ['f3'] }] }],
  },
  LETTER = structuredClone(SAM_LETTER);
LETTER.paragraphs[0]!.sentences[0]!.text = 'I would like to join Maple Robotics.';
/** Sam, signed in, with a resume saved and Claude's pretend answers ready. */
async function ready(t: TestContext, profile: Profile = SAM, size = { width: 1440, height: 900 }) {
  const s = await site(t),
    p = await s.open('/', size);
  s.model.answers = { resume: DRAFT, letter: LETTER };
  await s.signUp(p, 'sam');
  const [u] = await s.db.q<{ id: string }>('SELECT id FROM users');
  await s.db.as(u!.id, (q) =>
    q('INSERT INTO profiles (user_id, profile) VALUES ($1, $2)', [u!.id, JSON.stringify(profile)]),
  );
  const write = async (what: 'resume' | 'cover letter') => {
    await p.goto(`${s.url}/write/1${what === 'resume' ? '' : '?letter=1'}`);
    await p.getByRole('button', { name: `Write my ${what}` }).click();
    await p.locator('.cv').waitFor();
  };
  const saved = async () =>
    (
      await s.db.as(u!.id, (q) =>
        q<{ draft: { draft: typeof SAM_DRAFT; cut: number } }>('SELECT draft FROM resumes WHERE job_id = 1'),
      )
    )[0]!.draft;
  return { ...s, p, write, saved };
}
const words = (p: Page, name: string | RegExp) => p.getByRole('textbox', { name });
const saves = (p: Page) => p.getByRole('status').getByText('Saved', { exact: true }).waitFor();
const download = async (p: Page) => {
  // The engine starts a browser to print the PDF, which is slow when every test runs at once.
  const [f] = await Promise.all([
    p.waitForEvent('download', { timeout: 25_000 }),
    p.getByRole('button', { name: 'Download PDF' }).click(),
  ]);
  return { name: f.suggestedFilename(), text: await fileText(new Uint8Array(readFileSync((await f.path())!))) };
};
const fits = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

test('make a resume, edit it on the page, download it, then a letter', async (t) => {
  const s = await ready(t),
    { p } = s;
  await p.goto(`${s.url}/jobs/1`);
  await p.getByRole('link', { name: 'Make my resume' }).click();
  await p.getByRole('button', { name: 'Write my resume' }).click();
  const line = words(p, 'Bus Tracker, line 1');
  await line.waitFor();
  assert.deepEqual(await accessible(p), []);

  await line.fill('Built it with Kubernetes');
  await p.getByText('Your words don’t say “Kubernetes”').waitFor();
  await line.fill('Built a web app in Python and Flask');
  await p.getByText('Your words don’t say').waitFor({ state: 'detached' });
  await p.getByRole('group', { name: /^Bus Tracker/ }).click();
  await p
    .getByRole('listitem')
    .filter({ hasText: 'Stored trip history' })
    .getByRole('button', { name: 'Bring it back' })
    .click();
  await p.getByRole('button', { name: 'Read the new line' }).click();
  await p.getByRole('button', { name: 'Keep the new line' }).click();
  const resume = await download(p);
  assert.equal(resume.name, 'Sam Rivera - Maple Robotics - Resume.pdf');
  assert.match(resume.text, /Stored trip history in PostgreSQL/, 'the last edit is in the file');
  await p.reload();
  assert.equal(await words(p, 'Bus Tracker, line 1').textContent(), 'Built a web app in Python and Flask');

  await p.getByRole('link', { name: 'Cover letter' }).click();
  await p.getByRole('button', { name: 'Write my cover letter' }).click();
  await p.getByRole('heading', { name: 'Every claim points to a line on your resume' }).waitFor();
  assert.deepEqual(await accessible(p), []);
  await words(p, 'Greeting').fill('Hello Maple Robotics,');
  assert.match((await download(p)).text, /Hello Maple Robotics,/);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await fits(p));
  assert.deepEqual(s.problems, []);
});

test('a line is joined to the ask and to the original words, and its thread breaks when it goes past them', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('resume');
  const line = words(p, 'Bus Tracker, line 1'),
    run = (state: string) => p.locator(`.threads .run.lit.${state}`);
  await p.getByRole('button', { name: 'Keep the new line' }).click();
  await line.click();
  await run('solid').nth(1).waitFor({ state: 'attached' });
  assert.equal(await run('solid').count(), 2, 'one to what they ask for, one to Sam’s own words');
  assert.equal(await p.getByRole('button', { name: 'Python', exact: true }).getAttribute('aria-pressed'), 'true');
  const own = p.getByRole('group', { name: 'About this line' }).getByText(SAM.projects[0]!.bullets[0]!.text);
  await own.waitFor();

  await line.fill('Built a Python and Flask web app for 40 routes');
  await p.getByRole('heading', { name: 'One line has lost its proof' }).waitFor();
  await run('broken').waitFor({ state: 'attached' });
  assert.equal(await run('solid').count(), 0);
  await own.waitFor();
  assert.deepEqual(await accessible(p), []);

  await p.getByRole('button', { name: 'Use my words' }).click();
  await run('solid').nth(1).waitFor({ state: 'attached' });
  assert.equal(await run('broken').count(), 0);
  assert.equal(await line.textContent(), SAM.projects[0]!.bullets[0]!.text);
  await p.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await line.textContent(), 'Built a Python and Flask web app for 40 routes');

  await line.fill('Built a web app that shows live bus times for 3 routes');
  await p.getByRole('heading', { name: 'One line has lost its proof' }).waitFor({ state: 'detached' });
  assert.equal(await run('solid').count(), 1, 'without the word Python it no longer answers Python');
  await saves(p);
  assert.deepEqual(s.problems, []);
});

test('reworded lines are read or put back before the PDF', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('resume');
  await p.getByRole('heading', { name: '2 lines are reworded. Read them first' }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Download PDF' }).count(), 0);
  await p.getByRole('button', { name: 'Keep the new line' }).click();
  await p.getByRole('heading', { name: 'One line is reworded. Read it first' }).waitFor();
  assert.ok(
    await words(p, 'Cashier, line 1').evaluate((e) => e === document.activeElement),
    'it moves to the next one',
  );
  await p.getByRole('button', { name: 'Use my words' }).click();
  await p.getByRole('heading', { name: 'Every line points to where it came from' }).waitFor();
  await saves(p);
  await p.reload();
  await p.getByRole('button', { name: 'Download PDF' }).waitFor();
  assert.equal(await words(p, 'Cashier, line 1').textContent(), SAM.experience[0]!.bullets[0]!.text);
  assert.deepEqual(s.problems, []);
});

test('nothing typed is lost: a failed save says so, and leaving the page saves', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('resume');
  const line = words(p, 'Bus Tracker, line 1');
  await p.route('**/api/jobs/1/resume', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
  await line.fill('Built a web app in Flask');
  await p.getByText('Not saved. Can’t reach Workterm').waitFor();
  assert.equal(await line.textContent(), 'Built a web app in Flask');
  await p.getByRole('link', { name: 'Cover letter' }).click();
  await p.getByRole('button', { name: 'Write my cover letter' }).waitFor();
  await p.getByRole('link', { name: 'Resume', exact: true }).last().click();
  await line.waitFor();
  assert.equal(await line.textContent(), 'Built a web app in Flask', 'still there after leaving');
  await p.unroute('**/api/jobs/1/resume');
  await saves(p);
  assert.equal((await s.saved()).draft.projects[0]!.bullets[0]!.text, 'Built a web app in Flask');

  const put = p.waitForResponse((r) => r.request().method() === 'PUT' && r.ok());
  await line.fill('Built a web app in Python');
  await p.getByRole('link', { name: 'Cover letter' }).click();
  await put;
  assert.equal((await s.saved()).draft.projects[0]!.bullets[0]!.text, 'Built a web app in Python');
  assert.deepEqual(
    s.problems.filter((x) => !/ERR_FAILED/.test(x)),
    [],
  );
});

test('with the keyboard: Enter goes to the next line, Escape puts it back, an emptied line can come back', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('resume');
  const first = words(p, 'Bus Tracker, line 1'),
    was = await first.textContent();
  await first.focus();
  await p.keyboard.type('Not this ');
  await p.keyboard.press('Escape');
  assert.equal(await first.textContent(), was);
  await p.keyboard.press('Enter');
  assert.ok(await words(p, 'Cashier, line 1').evaluate((e) => e === document.activeElement));
  await words(p, 'Cashier, line 1').fill('');
  await p.keyboard.press('Enter');
  await p.getByText('Line taken out').waitFor();
  await p.getByRole('heading', { name: 'Cashier is missing' }).waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  assert.equal(await words(p, 'Cashier, line 1').textContent(), 'Helped 100 customers a day');
  assert.deepEqual(s.problems, []);
});

test('the page says what the PDF leaves out when it is too long, and marks the same lines', async (t) => {
  const many = (id: number) =>
      Array.from({ length: 12 }, (_, i) => ({
        id: `f${id + i}`,
        text: `Line ${id + i} about the bus times shown on the screen at the front of the shop for people who wait there`,
      })),
    profile = structuredClone(SAM);
  profile.projects[0]!.bullets = many(100);
  profile.experience = [200, 300, 400].map((n) => ({
    ...SAM.experience[0]!,
    id: `e${n}`,
    title: `Cashier ${n}`,
    bullets: many(n),
  }));
  const s = await ready(t, profile),
    { p } = s,
    all = (e: Profile['projects'][number]) => ({
      id: e.id,
      bullets: e.bullets.map((b) => ({ text: b.text, sources: [b.id] })),
    });
  s.model.answers.resume = {
    ...SAM_DRAFT,
    projects: profile.projects.map(all),
    experience: profile.experience.map(all),
  };
  await s.write('resume');
  await p.getByRole('group', { name: /^Bus Tracker/ }).click();
  for (;;) {
    const back = p.getByRole('button', { name: 'Bring it back' });
    if (!(await back.count())) break;
    await back.first().click();
  }
  await p.getByText('It’s too long for one page').waitFor();
  await saves(p);
  const { cut } = await s.saved(),
    gone = await p.locator('.cv .gone .line-text').allTextContents();
  assert.ok(cut > 0);
  assert.equal(gone.length, cut);
  const { text } = await download(p),
    printed = text.replace(/\s+/g, ' ');
  for (const x of gone) assert.ok(!printed.includes(x), x);
  for (const x of await p.locator('.cv li:not(.gone) .line-text').allTextContents()) assert.ok(printed.includes(x), x);
  assert.deepEqual(s.problems, []);
});

test('in a letter each claim is joined to its line, and a made up one has no proof', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('cover letter');
  await words(p, 'Paragraph 1, sentence 2').click();
  const note = p.getByRole('group', { name: 'About this line' });
  await note.getByText(SAM.projects[0]!.bullets[0]!.text).waitFor();
  await p.locator('.threads .run.lit.solid').nth(1).waitFor({ state: 'attached' });

  const last = words(p, 'Paragraph 2, sentence 1');
  await last.fill('At Corner Grocer I helped 100 customers a day. I led a team of 9 at Example Bank.');
  await p.keyboard.press('Enter');
  await p.getByRole('heading', { name: 'One sentence has no proof on your resume' }).waitFor();
  assert.equal(await last.textContent(), 'At Corner Grocer I helped 100 customers a day.');
  await p.getByRole('button', { name: 'Show it' }).click();
  await note.getByText('no line on your resume backs it up').waitFor();
  await p.locator('.threads .run.lit.broken').waitFor({ state: 'attached' });
  await note.getByRole('button', { name: 'Take it out' }).click();
  await p.getByRole('heading', { name: 'Every claim points to a line on your resume' }).waitFor();

  await last.fill('At Corner Grocer I helped 900 customers a day.');
  await p.getByText('Your words don’t say “900”').waitFor();
  await saves(p);
  await p.reload();
  await p.getByRole('heading', { name: 'One sentence has no proof on your resume' }).waitFor();
  await last.click();
  await note.getByRole('button', { name: 'Put it back' }).click();
  assert.equal(await last.textContent(), 'At Corner Grocer I helped 100 customers a day.');
  assert.deepEqual(s.problems, []);
});

test('a sentence that fits any company says so, and stops when it names something from the post', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('cover letter');
  const first = words(p, 'Paragraph 1, sentence 1'),
    note = p.getByRole('group', { name: 'About this line' });
  await p.getByRole('button', { name: /fits? any company$/ }).waitFor();
  await first.click();
  await note.getByText('You could send this to any company').waitFor();
  await note.getByText('Try naming one thing from their post').waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('button', { name: 'Download PDF' }).waitFor();

  await first.fill('I would like to write software that talks to sensors.');
  await note.getByText(/Only fits this job, because of .*sensors/).waitFor();
  assert.equal(await note.getByText('You could send this').count(), 0);
  assert.ok(await first.evaluate((e) => e === document.activeElement), 'the check never moves the person');
  await saves(p);
  assert.deepEqual(s.problems, []);
});

test('on a phone the note opens under its line, and the button sits above the menu', async (t) => {
  const s = await ready(t, SAM, { width: 390, height: 844 }),
    { p } = s;
  await s.write('resume');
  const line = words(p, 'Bus Tracker, line 1');
  await p.getByRole('button', { name: 'Read 2 new lines' }).click();
  const at = (await line.boundingBox())!,
    note = (await p.getByRole('group', { name: 'About this line' }).boundingBox())!,
    button = (await p.getByRole('button', { name: 'Read 2 new lines' }).boundingBox())!,
    menu = (await p.getByRole('navigation', { name: 'Main' }).boundingBox())!;
  assert.ok(note.y >= at.y + at.height - 1);
  assert.ok(button.height >= 44 && button.y + button.height <= menu.y);
  assert.equal(await line.getAttribute('aria-readonly'), 'true', 'a tap reads first');
  await p.getByRole('button', { name: 'Change this line' }).click();
  await p.keyboard.type(' in Toronto');
  await p.getByText('Your words don’t say “Toronto”').waitFor();
  assert.ok(await fits(p));
  assert.deepEqual(await accessible(p), []);
  await saves(p);
  assert.deepEqual(s.problems, []);
});

test('nothing fails the accessibility check in any design, light or dark', async (t) => {
  const s = await ready(t),
    { p } = s;
  await s.write('resume');
  await words(p, 'Cashier, line 1').fill('Trained 50 new cashiers');
  await p.getByRole('heading', { name: 'One line has lost its proof' }).waitFor();
  await saves(p);
  for (const design of ['daylight', 'timetable', 'evening'])
    for (const mode of ['light', 'dark']) {
      await p
        .context()
        .addCookies(Object.entries({ design, mode }).map(([name, value]) => ({ name, value, url: s.url })));
      await p.goto(`${s.url}/write/1`);
      await p.getByText('Your words don’t say “50”').waitFor();
      assert.deepEqual(await accessible(p), [], `${design}, ${mode}`);
    }
  await saves(p);
  assert.deepEqual(s.problems, []);
});
