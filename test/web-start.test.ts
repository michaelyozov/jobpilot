import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { joined, merged } from '../web/lib/starting.ts';
import { SAM } from './people.ts';
import { accessible, site } from './site.ts';

type Site = Awaited<ReturnType<typeof site>>;
const says = (...lines: [string, string[]][]) => ({ lines: lines.map(([text, sources]) => ({ text, sources })) });
const TILL = says(
  ['Served customers and counted cash at the end of the night', ['s1']],
  ['Opened a second till when the line got long', ['s2']],
);
const profile = async (s: Site, p: Page) => (await (await p.request.get(`${s.url}/api/profile`)).json())?.profile;
const box = (p: Page) => p.getByRole('textbox');
/** Kai worked at a till. He answers three of five questions. */
async function till(p: Page) {
  await p.getByRole('button', { name: 'A part-time job' }).click();
  for (const words of [
    'Cashier',
    'I served customers and I counted the cash at the end of the night.',
    'I opened a second till when the line got long. My email is kai@example.com.',
  ]) {
    await box(p).fill(words);
    await p.getByRole('button', { name: 'Next' }).click();
  }
  await p.getByRole('button', { name: 'Skip' }).click();
}

test('someone with no profile gets lines from their own words, and only what they keep is saved', async (t) => {
  const s = await site(t),
    p = await s.open();
  s.model.answers.resume = TILL;
  await s.signUp(p, 'kai', '/setup');
  await p.goto(`${s.url}/setup?new=1`);
  await p.getByRole('link', { name: 'I don’t have one yet' }).click();
  await till(p);
  await p.getByRole('button', { name: 'Back' }).click();
  await p.getByRole('button', { name: 'Back' }).click();
  assert.match(await box(p).inputValue(), /second till/, 'going back keeps what was typed');
  await p.reload();
  assert.match(await box(p).inputValue(), /second till/, 'and so does a reload');
  await p.getByRole('button', { name: 'Next' }).click();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.getByRole('button', { name: 'Make my lines' }).click();

  const first = p.getByRole('region', { name: 'Line 1' }),
    second = p.getByRole('region', { name: 'Line 2' });
  await first.getByText('Served customers and counted cash at the end of the night').waitFor();
  await first.getByText('I served customers and I counted the cash at the end of the night.').waitFor();
  assert.ok((await p.locator('.threads .solid').count()) >= 2, 'each line is joined to their words');
  await p.getByRole('region', { name: 'Left out' }).getByText('contact details').waitFor();
  assert.equal(await p.getByLabel(/^What you were/).inputValue(), 'Cashier');
  await p.getByRole('button', { name: 'Edit line 1' }).click();
  await p.getByRole('textbox', { name: 'Line 1' }).fill('Served customers and counted cash');
  await p.getByRole('button', { name: 'Done with line 1' }).click();
  await first.getByText('only you know if it’s true').waitFor();
  await p.getByRole('button', { name: 'Drop line 2' }).click();
  await p.getByRole('button', { name: 'Keep line 2' }).click();
  await p.getByRole('button', { name: 'Drop line 2' }).click();
  await p.reload();
  await first.getByText('Served customers and counted cash', { exact: true }).waitFor();
  assert.equal(await profile(s, p), undefined, 'nothing is saved yet');

  await p.getByRole('button', { name: 'Save this line' }).click();
  await p.getByText('Your name goes at the top').waitFor();
  await p.getByLabel(/^Your name/).fill('Kai Lund');
  await p.route('**/api/profile', (r) =>
    r.request().method() === 'PUT' ? r.fulfill({ status: 500, json: { problem: 'It broke.' } }) : r.continue(),
  );
  await p.getByRole('button', { name: 'Save this line' }).click();
  await p.getByText('It broke.').waitFor();
  await p.reload();
  await second.getByRole('button', { name: 'Keep line 2' }).waitFor();
  await p.unroute('**/api/profile');
  await p.getByRole('button', { name: 'Save this line' }).click();

  await p.getByText('You have 1 true line so far.').waitFor();
  const saved = await profile(s, p);
  assert.equal(saved.contact.name, 'Kai Lund');
  assert.deepEqual(
    saved.experience.map((e: any) => [e.title, e.bullets.map((b: any) => b.text)]),
    [['Cashier', ['Served customers and counted cash']]],
  );
  await p.getByRole('button', { name: 'Add another' }).click();
  await p.getByRole('heading', { name: 'Start with something real' }).waitFor();
  await p.getByRole('link', { name: 'Skip this for now' }).click();
  await p.waitForURL(/setup\?new=1/);
  await p.getByText('Question 1 of').waitFor();
  assert.deepEqual(
    s.problems.filter((x) => !/status of 500/.test(x)),
    [],
  );
});
test('a slow AI never holds the page, and an answer changed meanwhile wins', async (t) => {
  const s = await site(t),
    p = await s.open('/', { width: 390, height: 844 });
  let free = () => {};
  s.model.hold = new Promise<void>((ok) => (free = ok));
  s.model.answers.resume = TILL;
  await s.signUp(p, 'kai', '/setup');
  await p.goto(`${s.url}/start`);
  await till(p);
  await p.getByRole('button', { name: 'Make my lines' }).click();
  await p.getByText('This can take up to 20 seconds.').waitFor();
  await box(p).fill('I counted 40 boxes.');
  assert.equal(await p.getByText('This can take up to 20 seconds.').count(), 0);
  free();
  await p.waitForTimeout(600);
  assert.equal(await box(p).inputValue(), 'I counted 40 boxes.', 'nothing moved under them');
  await p.getByRole('button', { name: 'Make my lines' }).click();
  await p.getByRole('region', { name: 'Line 1' }).waitFor();
  assert.deepEqual(s.problems, []);
});
test('lines join a profile that is there, and a resume waiting to be checked is never thrown away', async (t) => {
  const s = await site(t),
    p = await s.open();
  s.model.fail = new Error('boom');
  await s.signUp(p, 'sam', '/setup');
  const headers = { origin: s.url };
  await p.request.put(`${s.url}/api/profile`, { data: { version: 0, profile: SAM }, headers });
  await p.goto(`${s.url}/start`);
  await till(p);
  await p.getByRole('button', { name: 'Make my lines' }).click();
  await p.getByText('these are your own words, just shorter').waitFor();
  assert.equal(await p.getByLabel(/^Your name/).count(), 0, 'it knows the name');

  await s.desk.idle();
  s.model.fail = null;
  await p.request.post(`${s.url}/api/profile/read`, { multipart: { text: 'Sam Rivera. '.repeat(20) }, headers });
  await s.desk.idle();
  await p.getByRole('button', { name: 'Save these 2 lines' }).click();
  await p.getByText('The resume you added comes first.').waitFor();
  await p.request.delete(`${s.url}/api/profile/reading`, { headers });
  await p.getByRole('button', { name: 'Save these 2 lines' }).click();

  await p.getByText('You have 6 true lines so far.').waitFor();
  const saved = await profile(s, p);
  assert.deepEqual(saved.projects, SAM.projects);
  assert.equal(saved.experience.length, 1, 'the same job, not a second one');
  assert.equal(saved.experience[0].bullets.length, 4);
});
test('every step passes the automatic checks in every design, and the Resume page leads here', async (t) => {
  const s = await site(t),
    p = await s.open('/', { width: 390, height: 844 });
  s.model.answers.resume = TILL;
  await s.signUp(p, 'kai', '/setup');
  await p.goto(`${s.url}/resume`);
  await p.getByRole('link', { name: 'Start with something you’ve done' }).click();
  const check = async (step: string) => {
    for (const design of ['daylight', 'timetable', 'evening'])
      for (const colorScheme of ['light', 'dark'] as const) {
        await p.context().addCookies([{ name: 'design', value: design, url: s.url }]);
        await p.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await p.reload();
        await p.locator('.leaf').waitFor();
        assert.deepEqual(await accessible(p), [], `${step}, ${design}, ${colorScheme}`);
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step);
      }
  };
  await p.getByRole('heading', { name: 'Start with something real' }).waitFor();
  await check('pick');
  await till(p);
  await check('question');
  await p.getByRole('button', { name: 'Make my lines' }).click();
  await p.getByRole('region', { name: 'Line 1' }).waitFor();
  await p.getByRole('button', { name: 'Drop line 2' }).click();
  await check('lines');
  await p.getByLabel(/^Your name/).fill('Kai Lund');
  await p.getByRole('button', { name: 'Save this line' }).click();
  await p.getByText('You have 1 true line so far.').waitFor();
  assert.deepEqual(await accessible(p), []);
  assert.deepEqual(s.problems, []);
});
test('saving twice adds a line once, and a line changed by hand outlives a new try', () => {
  const add = { name: 'Kai Lund', section: 'experience' as const, title: 'cashier ', lines: ['Ran the till'] },
    once = joined(SAM, add),
    had = [{ was: 'Ran the till', text: 'Ran the front till', from: ['I ran the till.'], keep: true }],
    fresh = [
      { text: 'Ran the till', from: ['I ran the till.'], by: 'ai' as const },
      { text: 'Swept the floor', from: ['I swept the floor.'], by: 'ai' as const },
    ];

  assert.equal(once.contact.name, 'Sam Rivera');
  assert.deepEqual(joined(once as typeof SAM, add), once);
  assert.deepEqual(
    merged(had, fresh, ['I ran the till. I swept the floor.']).map((l) => l.text),
    ['Ran the front till', 'Swept the floor'],
  );
  assert.deepEqual(
    merged(had, fresh, ['I swept the floor.']).map((l) => l.text),
    ['Ran the till', 'Swept the floor'],
    'not when its words are gone',
  );
});
