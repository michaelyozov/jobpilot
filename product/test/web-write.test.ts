import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileText } from '../../src/resume/extract.ts';
import { accessible, site } from './site.ts';
import { SAM, SAM_DRAFT, SAM_LETTER } from './people.ts';

test('make a resume, edit it, download it, then a letter', async (t) => {
  const s = await site(t),
    p = await s.open();
  s.model.answers = { resume: SAM_DRAFT, letter: SAM_LETTER };
  await s.signUp(p, 'sam');
  const [u] = await s.db.q<{ id: string }>('SELECT id FROM users');
  await s.db.as(u!.id, (q) =>
    q('INSERT INTO profiles (user_id, profile) VALUES ($1, $2)', [u!.id, JSON.stringify(SAM)]),
  );
  await p.goto(`${s.url}/jobs/1`);
  await p.getByRole('link', { name: 'Make my resume' }).click();
  await p.getByRole('button', { name: 'Write my resume' }).click();
  const line = p.getByLabel('Bus Tracker, line 1');
  await line.waitFor();
  assert.deepEqual(await accessible(p), []);
  await line.fill('Built it with Kubernetes');
  await p.getByText('Goes past your resume').waitFor();
  await line.fill('Built a web app in Python and Flask');
  await p.getByText('Goes past your resume').waitFor({ state: 'detached' });
  await p.getByRole('listitem').filter({ hasText: 'Stored trip history' }).getByRole('button', { name: 'Add' }).click();
  const [f] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download PDF' }).click()]);
  assert.equal(f.suggestedFilename(), 'Sam Rivera - Maple Robotics - Resume.pdf');
  assert.match(
    await fileText(new Uint8Array(readFileSync((await f.path())!))),
    /Stored trip history in PostgreSQL/,
    'the last edit is in the file',
  );
  await p.reload();
  assert.equal(await p.getByLabel('Bus Tracker, line 1').inputValue(), 'Built a web app in Python and Flask');
  await p.getByRole('link', { name: 'Cover letter' }).click();
  await p.getByRole('button', { name: 'Write my cover letter' }).click();
  await p.getByText('Where each claim came from').waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByLabel('Greeting').fill('Hello Maple Robotics,');
  await p.getByText('Saved', { exact: true }).waitFor();
  await p.frameLocator('iframe').getByText('Hello Maple Robotics,').waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(s.problems, []);
});
