import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { SAM } from './people.ts';
import { accessible, site } from './site.ts';

/** The numbers here are made up. Only the screen is tested, never how they are worked out. */
const answer = (p: Page, json: unknown, status = 200) => p.route('**/api/learn', (r) => r.fulfill({ status, json }));
const words = (p: Page) => p.getByRole('main').innerText();

test('until it is ready, the page says coming soon and claims nothing', async (t) => {
  const s = await site(t, {}, 3),
    p = await s.open();
  await s.signUp(p, 'ana');
  await answer(p, { ready: false, open: 0, steps: [] });
  await p.goto(`${s.url}/today`);
  await p.getByRole('link', { name: 'What should I learn next?' }).click();

  await p.getByText('Coming soon.').waitFor();
  assert.doesNotMatch(await words(p), /\d/, 'no numbers');
  assert.equal(await p.getByRole('listitem').filter({ hasText: 'complete' }).count(), 0);
  assert.deepEqual(await accessible(p), []);
  assert.deepEqual(s.problems, []);
});
test('when it is ready, each number opens its jobs, a few at a time', async (t) => {
  const s = await site(t, {}, 20),
    p = await s.open();
  await s.signUp(p, 'ana');
  await p.request.put(`${s.url}/api/profile`, { data: { version: 0, profile: SAM }, headers: { origin: s.url } });
  const ids = Array.from({ length: 7 }, (_, i) => i + 1);
  await answer(p, {
    ready: true,
    open: 12,
    steps: [
      { skill: 'Docker', jobs: [...ids, 999_999] },
      { skill: 'SQL', jobs: [8] },
      { skill: 'A skill with a very long name that somebody wrote out in full', jobs: [9, 10] },
    ],
  });
  await p.goto(`${s.url}/learn`);

  await p.getByText('Docker would complete 8 more jobs you could take.').waitFor();
  await p.getByText('SQL is next, with 1.').waitFor();
  assert.doesNotMatch(await words(p), /get you hired|will hire|guarantee/i);
  const number = p.getByRole('button', { name: '8 more jobs, see them' });
  await number.focus();
  await p.keyboard.press('Enter');
  const jobs = p.getByRole('list', { name: 'Jobs that ask for Docker' }).getByRole('link');
  await jobs.first().waitFor();
  assert.equal(await jobs.count(), 5);
  await p.getByRole('button', { name: 'Show 3 more' }).click();
  await jobs.nth(6).waitFor();
  assert.equal(await jobs.count(), 7, 'one that is gone is left out');
  assert.equal(await jobs.first().getAttribute('href'), '/jobs/1');
  assert.deepEqual(await accessible(p), []);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
test('a failure says so and can be tried again, and nobody sees it signed out', async (t) => {
  const s = await site(t, {}, 3),
    p = await s.open('/learn');
  await p.waitForURL(/sign-in\?next=\/learn/);
  await s.signUp(p, 'ana');
  await answer(p, { problem: 'It broke.' }, 500);
  await p.goto(`${s.url}/learn`);

  await p.getByText('It broke.').waitFor({ timeout: 15_000 });
  await p.unroute('**/api/learn');
  await answer(p, { ready: false, open: 0, steps: [] });
  await p.getByRole('button', { name: 'Try again' }).click();
  await p.getByText('Coming soon.').waitFor();
});
