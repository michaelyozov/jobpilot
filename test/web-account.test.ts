import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAM } from './people.ts';
import { accessible, site } from './site.ts';

test('sign up from a job, change the look, download the data, then delete everything', async (t) => {
  const s = await site(t),
    p = await s.open('/jobs/1');
  await p.getByRole('link', { name: 'See how you match' }).click();
  await p.getByLabel('Email').fill('ana@example.com');
  await p.getByLabel('Password').fill('short');
  await p.getByRole('button', { name: 'Make my account' }).click();
  assert.match(p.url(), /sign-in/);
  await p.getByLabel('Password').fill('correct horse battery');
  await p.getByRole('button', { name: 'Make my account' }).click();
  await p.waitForURL(/\/jobs\/1$/);
  await p.getByRole('link', { name: 'Settings' }).click();
  await p.getByText('ana@example.com').waitFor();
  await p.getByLabel('Timetable').check();
  await p.getByLabel('Dark', { exact: true }).check();
  await p.reload();
  assert.deepEqual(await p.evaluate(() => ({ ...document.documentElement.dataset })), {
    design: 'timetable',
    mode: 'dark',
  });
  assert.deepEqual(await accessible(p), []);
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    p.getByRole('link', { name: 'Download my data' }).click(),
  ]);
  assert.equal(JSON.parse(readFileSync((await file.path())!, 'utf8')).email, 'ana@example.com');
  await p.getByRole('button', { name: 'Delete my account' }).click();
  await p.getByLabel(/Your password/).fill('not the password');
  await p.getByRole('button', { name: 'Delete everything' }).click();
  await p.getByText('That password isn’t right.').waitFor();
  await p.getByLabel(/Your password/).fill('correct horse battery');
  await p.getByRole('button', { name: 'Delete everything' }).click();
  await p.waitForURL(`${s.url}/`);
  assert.equal((await s.db.q('SELECT 1 FROM users')).length, 0);
  assert.deepEqual(s.problems, []);
});
test('the first five minutes: account, resume, one question at a time, then jobs I can take', async (t) => {
  const s = await site(t),
    p = await s.open('/');
  await p.getByRole('link', { name: 'Make an account' }).click();
  await p.getByLabel('Email').fill('sam@example.com');
  await p.getByLabel('Password').fill('correct horse battery');
  await p.getByRole('button', { name: 'Make my account' }).click();
  await p.getByRole('heading', { name: 'Start with your resume' }).waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('link', { name: 'Add my resume' }).click();
  await p.waitForURL(/\/resume\?next=/);
  assert.equal(new URL(p.url()).searchParams.get('next'), '/setup?new=1', 'the resume page leads back here');

  // The resume page has its own tests. This is what it saves.
  const saved = await p.request.put(`${s.url}/api/profile`, {
    data: { version: 0, profile: SAM },
    headers: { origin: s.url },
  });
  assert.ok(saved.ok(), await saved.text());
  await p.goto(`${s.url}/setup?new=1`);

  const facts = p.getByRole('complementary', { name: 'What Workterm knows about you' });
  await facts.getByText('Lakeside University', { exact: false }).waitFor();
  await p.getByRole('heading', { name: 'Which terms are you free?' }).waitFor();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.getByRole('heading', { name: 'Where can you work?' }).waitFor();
  await p.getByRole('button', { name: 'Ontario' }).click();
  await facts.getByText('Ontario').waitFor();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Second' }).click();
  await p.getByRole('heading', { name: /co-op program/ }).waitFor();
  assert.equal(await p.evaluate(() => document.activeElement?.tagName), 'H1', 'the next question has the focus');
  await p.getByRole('button', { name: 'Yes' }).click();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.getByText('Your resume says April 2029').waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.getByRole('button', { name: 'Yes, April 2029' }).click();
  await p.getByRole('button', { name: 'English' }).click();
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'No', exact: true }).click();
  await p.getByText('It’s never sent to the AI, and it never changes the order of jobs.').waitFor();
  await p.getByRole('button', { name: 'Citizen', exact: true }).click();

  await p.waitForURL(/\/jobs\?take=yes/);
  const { setup } = await (await p.request.get(`${s.url}/api/setup`)).json();
  assert.deepEqual(setup, {
    year: 2,
    graduates: '2029-04',
    coop: true,
    terms: [],
    months: [],
    places: ['Ontario'],
    status: 'citizen',
    languages: ['English'],
    licence: false,
  });
  assert.ok(!JSON.stringify(s.model.asked).includes('citizen'));
  assert.deepEqual(s.problems, []);
});
test('no resume and nothing answered still leads to jobs, and answers can be changed later', async (t) => {
  const s = await site(t),
    p = await s.open('/', { width: 390, height: 844 });
  await s.signUp(p, 'bo', '/setup');
  await p.goto(`${s.url}/setup?new=1`);
  await p.getByRole('link', { name: 'I don’t have one yet' }).click();
  await p.getByRole('link', { name: 'Skip this for now' }).click();
  const jobs = await p.getByRole('link', { name: 'Show me jobs now' }).getAttribute('href');
  assert.equal(jobs, '/jobs?take=yes');
  for (let i = 0; i < 8; i++) await p.getByRole('button', { name: 'Skip' }).click();
  await p.getByRole('heading', { name: /in Canada/ }).waitFor();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.waitForURL(/\/jobs\?take=yes/);

  await p.goto(`${s.url}/setup?next=/settings`);
  await p.getByRole('button', { name: 'Third' }).click();
  await p.getByText('Saved', { exact: true }).waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.getByRole('link', { name: 'Done' }).click();
  await p.waitForURL(/\/settings$/);
  assert.equal((await (await p.request.get(`${s.url}/api/setup`)).json()).setup.year, 3);
  assert.deepEqual(s.problems, []);
});
test('an answer that can’t be saved comes back with the reason', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'bo', '/setup');
  await p.goto(`${s.url}/setup?new=1`);
  await p.getByRole('link', { name: 'I don’t have one yet' }).click();
  await p.getByRole('link', { name: 'Skip this for now' }).click();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.route('**/api/setup', (r) => r.fulfill({ status: 500, json: { problem: 'It broke.' } }));

  await p.getByRole('button', { name: 'Second' }).click();

  await p.getByText('That answer wasn’t saved. It broke.').waitFor();
  await p.getByRole('heading', { name: 'What year are you in now?' }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Second' }).getAttribute('aria-pressed'), 'false');
});
test('signing in only ever leads back to this site', async (t) => {
  const s = await site(t, {}, 1);
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
    const p = await s.open(`/sign-in?new=1&next=${encodeURIComponent(bad)}`);
    await p.getByLabel('Email').fill(`a${Math.random().toString(36).slice(2)}@example.com`);
    await p.getByLabel('Password').fill('correct horse battery');
    await p.getByRole('button', { name: 'Make my account' }).click();
    await p.waitForURL((u) => !u.pathname.startsWith('/sign-in'));
    assert.ok(p.url().startsWith(s.url));
  }
});
