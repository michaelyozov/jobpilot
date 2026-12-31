import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
test('signing in only ever leads back to this site', async (t) => {
  const s = await site(t, {}, 1);
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
    const p = await s.open(`/sign-in?new=1&next=${encodeURIComponent(bad)}`);
    await p.getByLabel('Email').fill(`a${Math.random().toString(36).slice(2)}@example.com`);
    await p.getByLabel('Password').fill('correct horse battery');
    await p.getByRole('button', { name: 'Make my account' }).click();
    await p.waitForURL(/\/jobs/);
    assert.ok(p.url().startsWith(s.url));
  }
});
