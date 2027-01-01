import test from 'node:test';
import assert from 'node:assert/strict';
import { accessible, site } from './site.ts';

test('save, apply with undo, add a next step, use the board, remove with undo', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'ana');
  await p.goto(`${s.url}/applications`);
  await p.getByText('Nothing here yet').waitFor();
  await p.goto(`${s.url}/jobs/1`);
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByRole('button', { name: 'Saved' }).waitFor();
  await p.getByRole('button', { name: 'I applied' }).click();
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByRole('button', { name: 'I applied' }).click();
  await p.getByRole('link', { name: 'Applied', exact: true }).click();
  await p.waitForURL(/applications/);
  await p.getByRole('button', { name: /^Details for/ }).click();
  assert.deepEqual(await accessible(p), []);
  await p.getByLabel('Next step').fill('Phone interview');
  await p.getByLabel('When').fill(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }));
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText('Phone interview for Maple Robotics, today').waitFor();
  await p.getByRole('button', { name: 'Board' }).click();
  await p.locator('.ticket').dragTo(p.getByRole('region', { name: 'Interview' }));
  await p.getByRole('region', { name: 'Interview' }).locator('.ticket').waitFor();
  assert.deepEqual(await accessible(p), []);
  await p.reload();
  assert.equal(await p.getByLabel(/^Stage for/).inputValue(), 'interview');
  const line = p.getByRole('list', { name: /^Timeline for/ }).getByRole('listitem');
  assert.deepEqual(
    (await line.allInnerTexts()).map((x) => x.split('\n')[0]),
    ['Saved', 'Applied', 'Interview', 'Phone interview'],
    'what happened in order, then what comes next, and no trace of the undone slip',
  );
  await p.getByRole('button', { name: /^Details for/ }).click();
  await p.getByRole('button', { name: 'Take off my list' }).click();
  await p.getByText('Nothing here yet').waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  await p.getByText('Phone interview for Maple Robotics, today').waitFor();
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(await accessible(p), []);
  assert.deepEqual(s.problems, []);
});
test('the post you applied to stays, even after the company changes it', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'ana');
  await p.goto(`${s.url}/jobs/1`);
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.goto(`${s.url}/applications`);
  await p.getByLabel(/^Stage for/).waitFor();
  assert.equal(await p.getByRole('button', { name: 'The post you applied to' }).count(), 0, 'saving keeps no copy');
  await p.getByLabel(/^Stage for/).selectOption('applied');
  const opener = p.getByRole('button', { name: 'The post you applied to' });
  await opener.waitFor();
  await s.db.q("UPDATE jobs SET description = 'Something else entirely', title = 'Another job' WHERE id = 1");

  await opener.focus();
  await p.keyboard.press('Enter');
  const kept = p.getByRole('dialog');
  await kept.getByText('We build robots that sort recycling.').waitFor();
  assert.equal(await kept.getByRole('heading', { level: 2 }).innerText(), 'Robotics Software Co-op');
  assert.deepEqual(await accessible(p), []);
  await p.keyboard.press('Escape');

  await kept.waitFor({ state: 'detached' });
  assert.match((await p.evaluate(() => document.activeElement?.textContent)) ?? '', /The post you applied to/);
  assert.deepEqual(s.problems, []);
});
test('a kept post that can’t load says so and can be tried again', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'ana');
  await p.request.put(`${s.url}/api/applications/1`, { data: { stage: 'applied' }, headers: { origin: s.url } });
  await p.route('**/api/applications/1/post', (r) => r.fulfill({ status: 500, json: { problem: 'It broke.' } }));
  await p.goto(`${s.url}/applications`);

  await p.getByRole('button', { name: 'The post you applied to' }).click();
  await p.getByText('It broke.').waitFor();
  await p.unroute('**/api/applications/1/post');
  await p.getByRole('button', { name: 'Try again' }).click();

  await p.getByRole('dialog').getByText('We build robots that sort recycling.').waitFor();
});
test('a stage that can’t be saved goes back, and typed notes survive closing the details', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'ana');
  await p.request.put(`${s.url}/api/applications/1`, { data: { stage: 'saved' }, headers: { origin: s.url } });
  await p.goto(`${s.url}/applications`);
  await p.route('**/api/applications/1', (r) => r.fulfill({ status: 500, json: { problem: 'Not saved. Try again.' } }));

  await p.getByLabel(/^Stage for/).selectOption('interview');
  await p.getByText('Not saved. Try again.').waitFor();
  assert.equal(await p.getByLabel(/^Stage for/).inputValue(), 'saved');
  await p.getByRole('button', { name: /^Details for/ }).click();
  await p.getByLabel('Notes').fill('Asked for Priya');
  await p.getByRole('button', { name: /^Details for/ }).click();
  await p.getByRole('button', { name: 'Board' }).click();
  await p.getByRole('button', { name: 'List' }).click();
  await p.getByRole('button', { name: /^Details for/ }).click();
  assert.equal(await p.getByLabel('Notes').inputValue(), 'Asked for Priya');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await p.getByText('Not saved. Try again.').waitFor();
  assert.equal(await p.getByLabel('Notes').inputValue(), 'Asked for Priya', 'a failed save keeps them too');
});
const inDays = (n: number) =>
  new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
test('only a real interview starts the 45 days', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'ana');
  await s.db.q("UPDATE jobs SET areas = '{Ontario}' WHERE id = 1");
  await p.request.put(`${s.url}/api/applications/1`, { data: { stage: 'applied' }, headers: { origin: s.url } });
  await p.goto(`${s.url}/applications`);
  const question = p.getByRole('form', { name: 'Was this an interview, or a first screening call?' }),
    row = p.locator('#job-1');

  await p.getByLabel(/^Stage for/).selectOption('interview');
  await question.waitFor();
  assert.deepEqual(await accessible(p), []);
  await question.getByRole('button', { name: 'Undo the move' }).click();
  await question.waitFor({ state: 'detached' });
  await p.waitForFunction(() => document.querySelector<HTMLSelectElement>('#job-1 select')?.value === 'applied');
  await p.getByLabel(/^Stage for/).selectOption('interview');
  await question.getByRole('button', { name: 'A screening call' }).click();
  await question.waitFor({ state: 'detached' });
  assert.equal(await row.getByText('Day 45').count(), 0, 'a screening call starts nothing');
  assert.equal(await p.evaluate(() => document.activeElement?.tagName), 'SELECT', 'the keyboard keeps its place');

  await row.getByRole('button', { name: 'Add the interview day' }).click();
  await question.getByLabel('Day').fill(inDays(-3));
  await question.getByRole('button', { name: 'An interview' }).click();
  await row.getByText('Day 45 is').waitFor();
  await row.getByRole('button', { name: 'What is day 45?' }).click();
  await row.getByText('Many Ontario employers have to tell you within 45 days').waitFor();
  await row.getByText('This is not legal advice.').waitFor();
  assert.match(
    (await row.getByRole('link', { name: 'Read Ontario’s guide' }).getAttribute('href')) ?? '',
    /^https:\/\/www\.ontario\.ca\//,
  );
  assert.equal(await row.getByRole('button', { name: 'Copy the message' }).count(), 0, 'not before day 45 is over');
  assert.deepEqual(s.problems, []);
});
test('after day 45 there is a polite message to copy, and Today offers it', async (t) => {
  const s = await site(t),
    p = await s.open();
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await s.signUp(p, 'ana');
  await s.db.q("UPDATE jobs SET areas = '{Ontario}' WHERE id = 1");
  await p.request.put(`${s.url}/api/applications/1`, {
    data: { stage: 'interview', interviewOn: inDays(-50) },
    headers: { origin: s.url },
  });
  await p.goto(`${s.url}/today`);
  await p.getByText('It’s been 50 days since your interview with Maple Robotics').waitFor();
  await p.getByRole('link', { name: 'See a message to copy' }).click();

  const text = p.getByLabel('If you haven’t heard back, you could send this');
  await text.waitFor();
  assert.doesNotMatch(await p.locator('#job-1').innerText(), /broke|must reply|against the law|illegal/i);
  assert.doesNotMatch(await text.inputValue(), /45|law|must|\[/i, 'a question, with nothing left to fill in');
  await text.fill('Hello from me');
  await p.getByRole('button', { name: 'See a message to copy' }).click();
  await p.getByRole('button', { name: 'See a message to copy' }).click();
  assert.equal(await text.inputValue(), 'Hello from me', 'what they typed is kept');
  await p.getByRole('button', { name: 'Copy the message' }).click();
  await p.getByRole('button', { name: 'Copied' }).waitFor();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), 'Hello from me');
  assert.deepEqual(await accessible(p), []);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(s.problems, []);
});
test('outside Ontario there is no date, and an answer that can’t be saved comes back', async (t) => {
  const s = await site(t),
    p = await s.open();
  await s.signUp(p, 'ana');
  await s.db.q("UPDATE jobs SET areas = '{Quebec}' WHERE id = 1");
  await p.request.put(`${s.url}/api/applications/1`, { data: { stage: 'interview' }, headers: { origin: s.url } });
  await p.goto(`${s.url}/applications`);
  const question = p.getByRole('form', { name: /^Was this an interview/ });
  await p.getByRole('button', { name: 'Add the interview day' }).click();
  await p.route('**/api/applications/1', (r) => r.fulfill({ status: 500, json: { problem: 'Not saved. Try again.' } }));
  await question.getByLabel('Day').fill(inDays(-50));
  await question.getByRole('button', { name: 'An interview' }).click();
  await p.getByText('Not saved. Try again.').waitFor();
  assert.equal(await question.getByLabel('Day').inputValue(), inDays(-50), 'the day they picked is kept');
  await p.unroute('**/api/applications/1');
  await question.getByRole('button', { name: 'An interview' }).click();
  await p.getByText(/^Interviewed/).waitFor();
  await p.reload();
  await p.getByText(/^Interviewed/).waitFor();
  assert.equal(await p.getByText('Day 45').count(), 0);
});
