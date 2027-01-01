import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { SAM } from './people.ts';
import { accessible, site } from './site.ts';

const MINE = {
  year: 2,
  graduates: '2029-04',
  coop: true,
  terms: ['Summer 2027'],
  months: [4],
  places: ['Ontario'],
  status: 'citizen',
  languages: ['English'],
  licence: null,
};
const day = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
type Site = Awaited<ReturnType<typeof site>>;
const put = async (s: Site, p: Page, path: string, data: unknown) => {
  const r = await p.request.put(`${s.url}/api${path}`, { data, headers: { origin: s.url } });
  assert.ok(r.ok(), await r.text());
};
/** Two jobs that ask for a licence, one that closes in five days, and an interview tomorrow. */
async function busy(s: Site, p: Page) {
  await s.signUp(p, 'sam', '/setup');
  await put(s, p, '/profile', { version: 0, profile: SAM });
  await put(s, p, '/setup', MINE);
  await put(s, p, '/applications/9', { stage: 'interview', nextStep: 'Phone interview', nextOn: day(1) });
}
const thing = (p: Page, text: string | RegExp) => p.locator('section', { hasText: text });

test('Today shows three things at most, and doing one brings the next with a way back', async (t) => {
  const s = await site(t),
    p = await s.open();
  await busy(s, p);
  await s.db.q("UPDATE jobs SET detail = 'read', deadline = $1 WHERE id = 2", [day(5)]);
  // Only a post with requirements to read can say "You can apply".
  await s.db.q(
    "UPDATE jobs j SET detail = 'read', description = a.description, facts = a.facts FROM jobs a WHERE a.id = 1 AND j.id IN (3, 4, 5, 6)",
  );
  await put(s, p, '/applications/8', { stage: 'applied', appliedOn: day(-20) });
  await p.goto(`${s.url}/`);
  await p.waitForURL(/\/today$/);
  await p.getByRole('heading', { name: 'Three things today, Sam' }).waitFor();
  assert.equal(await p.locator('.thing').count(), 3);
  await thing(p, 'Phone interview for Company 9 is tomorrow.').waitFor();
  await thing(p, 'Company 2 closes in 5 days').waitFor();
  assert.equal(await p.getByText('No news from Company 8').count(), 0, 'the fourth waits');

  await p.getByRole('button', { name: 'It’s done' }).click();
  await p.getByText('No news from Company 8').waitFor();
  await p.getByRole('heading', { name: 'Three things left today, Sam' }).waitFor();
  await p.getByText('Phone interview for Company 9 is done.').getByRole('button', { name: 'Undo' }).click();
  await thing(p, 'Phone interview for Company 9 is tomorrow.').waitFor();
  await thing(p, 'You can take').getByRole('button', { name: /^Save/ }).click();
  await p.getByText(/^Saved three jobs\./).waitFor();
  await p.getByRole('link', { name: 'See them in Applications' }).click();

  await p.getByText('Phone interview for Company 9, tomorrow').waitFor();
  await p
    .getByLabel(/^Stage for/)
    .nth(4)
    .waitFor();
  assert.equal(await p.getByLabel(/^Stage for/).count(), 5);
  assert.deepEqual(s.problems, []);
});
test('something that can’t be saved comes back to Today with the reason', async (t) => {
  const s = await site(t),
    p = await s.open();
  await busy(s, p);
  await p.goto(`${s.url}/today`);
  await p.route('**/api/applications/9', (r) => r.fulfill({ status: 500, json: { problem: 'It broke.' } }));

  await p.getByRole('button', { name: 'It’s done' }).click();

  await p.getByText('It broke.').waitFor();
  await thing(p, 'Phone interview for Company 9 is tomorrow.').waitFor();
});
test('a question that settles jobs is answered right there, and new jobs are new only once', async (t) => {
  const s = await site(t),
    p = await s.open();
  const { takeDetail } = await import('../server/store.ts');
  for (const id of [1, 2, 3])
    await takeDetail(s.db, id, 'Requirements\n\n• A valid driver’s licence is required\n• Python', new Date());
  await s.signUp(p, 'sam', '/setup');
  await put(s, p, '/setup', MINE);
  await p.goto(`${s.url}/today`);
  const ask = thing(p, 'ask for a driver’s licence');
  await ask.getByText('A valid driver’s licence is required').waitFor();

  await ask.getByRole('button', { name: 'Yes, I have a licence' }).click();
  await p.getByText('Got it. That settles three jobs.').waitFor();
  await p.waitForFunction(() => fetch('/api/setup').then(async (r) => (await r.json()).setup.licence === true));
  await p.reload();
  await thing(p, 'You can take three open jobs').waitFor();

  // Three days later, with one more job in the list.
  const [v] = (await p.context().cookies()).filter((c) => c.name === 'seen');
  assert.ok(v, 'the visit is kept on this device');
  const [, last] = v.value.split('~');
  await p.context().addCookies([{ ...v, value: `~2.${Number(last!.split('.')[1]) - 3 * 86_400_000}` }]);
  await p.goto(`${s.url}/today`);
  await thing(p, 'One new job you can take came in since').waitFor();
  assert.deepEqual(s.problems, []);
});
test('with nothing to do, Today says what is true and points at the jobs', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'sam', '/setup');
  await put(s, p, '/setup', { ...MINE, licence: true });
  await put(s, p, '/profile', { version: 0, profile: SAM });
  await p.context().addCookies([{ name: 'seen', value: `~999.${Date.now() - 86_400_000}`, url: s.url }]);
  await p.goto(`${s.url}/today`);

  await p.getByRole('heading', { name: 'Nothing needs you today, Sam' }).waitFor();
  await p.getByText('No date is due this week').waitFor();
  await p.getByRole('link', { name: 'All 60 open jobs' }).waitFor();
  assert.deepEqual(await accessible(p), []);
});
test('the front page ties a real post to an example student, and says it is an example', async (t) => {
  const s = await site(t, {}, 3),
    p = await s.open('/');

  await p.getByText('Python and SQL').waitFor();
  await p.getByText('Example student, not a real person').waitFor();
  await p.getByText('They have nothing to do with Workterm.', { exact: false }).waitFor();
  await p.getByText('Not on Sam’s resume, so Workterm says so.').waitFor();
  const ends = await p.locator('[data-end]').evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.end));
  assert.deepEqual(
    ends.filter((e) => e?.startsWith('ask')).map((e) => e!.replace('ask', 'line')),
    ends.filter((e) => e?.startsWith('line')),
    'every ask that has a thread has its proof',
  );
  assert.deepEqual(s.problems, []);
});
test('with no jobs at all, the front page and Today still make sense', async (t) => {
  const s = await site(t, {}, 0),
    p = await s.open('/');
  await p.getByRole('link', { name: 'See open jobs' }).waitFor();
  assert.equal(await p.locator('.pitch').count(), 0);
  await s.signUp(p, 'bo', '/today');
  await p.getByText('No jobs are here yet.', { exact: false }).waitFor();
  assert.deepEqual(s.problems, []);
});
test('these screens pass the automatic checks in every design, and fit a phone', async (t) => {
  const s = await site(t),
    p = await s.open();
  await busy(s, p);
  await put(s, p, '/applications/1', { stage: 'applied', appliedOn: day(-20) });
  await s.db.q('UPDATE companies SET hue = (id * 47) % 360');
  await s.db.q("UPDATE jobs SET detail = 'read', title = $1 WHERE id IN (3, 4, 5)", [
    'Guidance, Navigation and Control Software Engineering Intern, Research and Development (8 to 16 months)',
  ]);
  const found: string[] = [];
  for (const path of ['/today', '/applications', '/setup', '/setup?new=1', '/settings']) {
    await p.goto(s.url + path);
    await p.locator('h1').first().waitFor();
    for (const design of ['daylight', 'timetable', 'evening'])
      for (const mode of ['light', 'dark']) {
        await p.evaluate(
          ([d, m]) => {
            document.documentElement.dataset.design = d;
            document.documentElement.dataset.mode = m;
          },
          [design, mode],
        );
        await p.waitForTimeout(200);
        found.push(...(await accessible(p)).map((v) => `${path} ${design} ${mode} ${v}`));
      }
    await p.setViewportSize({ width: 390, height: 844 });
    if (!(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)))
      found.push(`${path} is too wide`);
    await p.setViewportSize({ width: 1440, height: 900 });
  }
  assert.deepEqual(found, []);
  assert.deepEqual(s.problems, []);
});
