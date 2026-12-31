import test from 'node:test';
import assert from 'node:assert/strict';
import { accessible, site } from './site.ts';
import { SAM_READ, SAM_TEXT } from './people.ts';

const file = { name: 'sam.txt', mimeType: 'text/plain', buffer: Buffer.from(SAM_TEXT) };
test('from a job: sign up, add a resume, check it, see the match, then add what was left out', async (t) => {
  const s = await site(t),
    p = await s.open();
  s.model.answers.upload = { ...SAM_READ, summary: 'Prize winning builder' };
  await s.signUp(p, 'sam', '/jobs');
  await p.goto(`${s.url}/jobs/1`);
  await p.getByRole('link', { name: 'See how you match' }).click();
  await p.waitForURL(/resume/);
  assert.deepEqual(await accessible(p), []);
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 0, 0]) });
  await p.getByText('That one is something else').waitFor();
  let go = () => {};
  s.model.hold = new Promise<void>((r) => {
    go = r;
  });
  await p.locator('input[type=file]').setInputFiles(file);
  await p.getByText('Reading your resume').waitFor();
  await p.reload();
  await p.getByText('Reading your resume').waitFor();
  go();
  await p.getByText('One part needs a look').waitFor();
  await p.getByText('Is it right?').waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByLabel(/Summary/).fill('');
  await p.getByText('You’ve checked everything').waitFor();
  await p.getByRole('button', { name: 'This is all true' }).click();
  await p.waitForURL(/\/jobs\/1$/);
  await p.getByText('You have 2 of the 3 things').waitFor();
  await p.getByText('Built a web app in Python and Flask').waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('button', { name: 'I have this' }).click();
  await p.getByLabel(/What did you do with Kubernetes/).fill('Ran the bus tracker on a Kubernetes cluster');
  await p.getByRole('button', { name: 'Add to my resume' }).click();
  await p.getByText('You have 3 of the 3 things').waitFor();
  await p.getByText('Kubernetes now counts').waitFor();
  await p.getByRole('link', { name: 'Resume', exact: true }).click();
  await p.getByText('Ran the bus tracker on a Kubernetes cluster').waitFor();
  assert.deepEqual(s.problems, []);
});
test('editing: commas while typing, nothing lost, empty lines dropped, works by hand and on a phone', async (t) => {
  const s = await site(t),
    p = await s.open('/', { width: 390, height: 844 });
  await s.signUp(p, 'kim', '/resume');
  await p.getByRole('button', { name: 'Type it in myself' }).click();
  await p.getByLabel('Name', { exact: true }).fill('Kim Example');
  await p.getByLabel('Skills, separated by commas').pressSequentially('Python (pandas, NumPy), SQL, ');
  assert.equal(await p.getByLabel('Skills, separated by commas').inputValue(), 'Python (pandas, NumPy), SQL, ');
  await p.getByRole('button', { name: 'Add a project' }).click();
  await p.getByLabel('Project', { exact: true }).fill('Garden log');
  await p.getByLabel('Project, line 1').or(p.getByLabel('Garden log, line 1')).fill('Logged plants in SQL');
  await p.getByRole('button', { name: 'Add a line' }).click();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.getByRole('button', { name: 'This is all true' }).click();
  await p.waitForURL(/sort=match/);
  const [saved] = await s.db.q<{ profile: typeof SAM_READ }>('SELECT profile FROM profiles');
  assert.deepEqual(saved!.profile.skills[0]!.items, ['Python (pandas, NumPy)', 'SQL']);
  assert.equal(saved!.profile.projects[0]!.bullets.length, 1);
  assert.deepEqual(s.problems, []);
});
