import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'playwright';
import { about, closeBrowser, PROFILE, RESUME, start, until } from './browser.ts';
import { DEFAULTS } from '../src/core/app.ts';
import { listing } from './browser.ts';

after(closeBrowser);
const title = (p: Page) => p.locator('.open h1').innerText();
const main = (p: Page) => p.locator('.acts .go');
/** The highlighted row must be fully visible in the list. */
const inView = (p: Page) => p.evaluate(() => { const r = document.querySelector('[aria-selected=true]')?.getBoundingClientRect(), s = document.querySelector('.scroll')!.getBoundingClientRect(); return !!r && r.top >= s.top - 1 && r.bottom <= s.bottom + 1; });

test('task 1: a resume file and three questions lead to the first list', async (t) => {
  const { page, app } = await start(t, { fresh: true, listings: [listing(1, { description: about(1) }), listing(2, { locations: ['Paris, France'], description: about(2) })] });
  await page.locator('input[type=file]').setInputFiles({ name: 'resume.txt', mimeType: 'text/plain', buffer: Buffer.from(RESUME) });

  await page.getByRole('heading', { name: 'Is this right?' }).waitFor();
  assert.equal(await page.locator('.flag').count(), 1, 'the line that is not in the file is marked');
  assert.equal(app.profile, undefined, 'nothing uses the resume before the user confirms it');
  await page.locator('.flag').click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Computer science student who builds software.'); await page.keyboard.press('Enter');
  await until(() => app.store.get<any>('draft')?.profile.summary.startsWith('Computer'), 'the fix is saved');
  await page.reload(); await page.getByText('Computer science student who builds').waitFor();
  await page.getByRole('button', { name: 'This is right' }).click();

  await page.getByText('Question 1 of 3').waitFor(); await page.getByRole('button', { name: /Summer/ }).click(); await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Ontario' }).click(); await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Up to 4 months' }).click(); await page.getByRole('button', { name: 'Find jobs' }).click();

  await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('.row').count(), 1, 'the job in Paris is left out');
  assert.deepEqual([app.settings.search.places, app.settings.search.lengths, app.settings.search.terms.length], [['Ontario'], [4], 1], 'the last answer is saved before looking');
});

test('task 2: ten jobs in ten key presses, always in view, and undo brings them back in place', async (t) => {
  const { page, app } = await start(t, { seed: ({ rated }) => { for (let i = 0; i < 60; i++) rated(i, 95 - i); } });
  await page.locator('.row').first().waitFor(); for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown');
  const place = await page.locator('.scroll').evaluate((e) => e.scrollTop), first = await title(page); assert.ok(place > 0); assert.equal(first, 'Software Intern 25');

  for (let i = 0; i < 10; i++) {
    assert.equal(await title(page), `Software Intern ${25 + i}`, 'the next one opens');
    await page.keyboard.press(i % 3 === 2 ? 'k' : 's'); assert.ok(await inView(page), 'no scrolling needed');
  }

  await until(() => app.store.jobs().filter((j) => j.status === 'skipped').length === 7, 'seven are skipped'); assert.equal(app.store.rows().filter((r) => r.kept).length, 3);
  assert.ok(Math.abs(await page.locator('.scroll').evaluate((e) => e.scrollTop) - place) < 60, 'the list did not jump');
  await page.waitForTimeout(3000); assert.equal(await title(page), 'Software Intern 35', 'refreshing in the background keeps the place');

  for (let i = 0; i < 10; i++) await page.keyboard.press('u');
  await until(() => app.store.rows().every((r) => r.status === 'scored' && !r.kept), 'everything is back');
  assert.equal(await title(page), first); assert.ok(await inView(page));
});

test('task 3: a job behind a wall takes two clicks and a copy, then the next one opens', async (t) => {
  const { page, app, opened } = await start(t, { seed: ({ unread }) => { unread(1); unread(2); unread(3); } });
  const copy = (s: string) => page.evaluate((x) => navigator.clipboard.writeText(x), s), job = Number((await title(page)).match(/\d+/)![0]);
  await main(page).click(); await until(() => opened.length === 1, 'the posting opens'); assert.match(opened[0]!, new RegExp(`job/${job}$`)); await page.bringToFront();

  await copy('A recipe for bread. '.repeat(10)); await main(page).click();
  await page.getByText(`This doesn’t mention Company ${job}`).waitFor(); assert.equal(app.store.job(app.store.rows().find((r) => r.company === `Company ${job}`)!.id)!.description ?? null, null, 'the wrong page is not saved without asking');
  await page.getByRole('button', { name: 'No, I’ll copy again' }).click();

  await copy(about(job)); await main(page).click();
  await until(() => app.store.jobs().filter((j) => j.description === about(job)).length === 1, 'it is saved');
  await until(async () => !(await title(page)).endsWith(` ${job}`), 'the next one opens'); assert.match(await main(page).innerText(), /Add description/);
  await until(() => app.store.rows().find((r) => r.company === `Company ${job}`)!.score === 82, 'the job is rated');
  await page.keyboard.press('u'); await until(() => app.store.jobs().every((j) => !j.description), 'undo removes the description');
});

test('without permission to read the clipboard, there is a box to paste into', async (t) => {
  const { page, app } = await start(t, { clipboard: false, seed: ({ unread }) => { unread(1); } });
  await page.evaluate(() => { navigator.clipboard.readText = () => Promise.reject(new Error('no')); });
  await main(page).click(); await page.bringToFront(); await main(page).click();
  const box = page.getByRole('textbox', { name: 'Job description' }); await box.fill('too short'); await main(page).click(); await page.getByText('too short to be').waitFor();
  await box.fill(about(1)); await main(page).click(); await until(() => app.store.jobs()[0]!.description === about(1), 'it is saved');
});

test('task 4: one click makes the resume, then check, open, applied, and the board', async (t) => {
  const { page, app, opened } = await start(t, { slowModel: 300, seed: ({ rated }) => { rated(1, 90); rated(2, 80); } });
  await main(page).click(); await page.getByRole('heading', { name: 'Making your resume' }).waitFor();
  await page.keyboard.press('ArrowDown'); assert.equal(await title(page), 'Software Intern 2', 'he can keep going meanwhile');
  await page.getByText('Your resume for Company 1 is ready').waitFor({ timeout: 25_000 }); await page.locator('.row', { hasText: 'Software Intern 1' }).click();

  await main(page).click(); await page.locator('mark').first().waitFor();
  assert.deepEqual(await page.locator('mark').allInnerTexts(), ['Built a Java flashcard app with CSV import.'], 'only the reworded line is marked');
  await page.getByText('See the finished page').click(); await page.locator('iframe').waitFor();
  await page.getByRole('button', { name: 'Use mine' }).click(); await page.getByText('This is your own line.').waitFor({ timeout: 15_000 });
  assert.equal(app.record(1).resume!.draft.projects[0]!.bullets[0]!.text, 'Built a flashcard app in Java with CSV import.');
  assert.match(await main(page).innerText(), /It’s all true/, 'changing a line does not skip the check');

  await main(page).click(); await until(async () => /Open application/.test(await main(page).innerText()), 'the resume is checked'); await main(page).click();
  await page.getByText('Left for you').waitFor(); assert.deepEqual(opened, ['form https://jobs.lever.co/x/1']); assert.equal(app.store.job(1)!.status, 'tailored', 'opening a form is not applying');
  assert.equal(await page.getByLabel('Answer to reuse for Gender').count(), 0, 'personal questions cannot be saved');
  await page.getByLabel('Answer to reuse for Why us?').fill('I like Java.'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await until(() => app.answers.saved.length === 1, 'the answer is kept');

  await main(page).click(); await until(() => app.store.job(1)!.status === 'applied', 'it is marked as applied');
  await page.getByRole('button', { name: /^Applied/ }).click(); await page.locator('.app', { hasText: 'Company 1' }).waitFor();
  await page.keyboard.press('u'); await until(() => app.store.job(1)!.status === 'tailored', 'undo works from any place'); await page.getByText('Nothing here yet').waitFor();
});

test('resume edits survive switching places, closing the page, and can be undone', async (t) => {
  const { page, app, url } = await start(t); const me = () => page.getByRole('button', { name: /^Me/ }).click(), edit = async (from: string, to: string) => { await page.getByRole('button', { name: new RegExp(from) }).click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type(to); };
  await me(); await edit('Built a flashcard app', 'Built a card app in Java.'); await page.getByRole('button', { name: /^Jobs/ }).click(); await me();
  await page.getByText('Built a card app in Java.').waitFor(); await until(() => app.profile!.projects[0]!.bullets[0]!.text === 'Built a card app in Java.', 'it is saved');
  assert.deepEqual(app.profile!.projects[0]!.bullets.map((b) => b.id), ['f1', 'f2'], 'older resumes still point at the same lines');

  await edit('Added tests', 'Added many tests.'); await page.keyboard.press('Enter'); await page.goto('about:blank'); await until(() => app.profile!.projects[0]!.bullets[1]!.text === 'Added many tests.', 'closing at once still saves');
  await page.goto(url); await me(); await page.locator('.entry li').first().hover(); await page.getByRole('button', { name: 'Remove line 1 of Flashcards' }).click(); await until(() => app.profile!.projects[0]!.bullets.length === 1, 'the line is gone');
  await page.keyboard.press('u'); await until(() => app.profile!.projects[0]!.bullets.length === 2, 'undo brings it back'); assert.equal(app.profile!.projects[0]!.bullets[0]!.id, 'f1');

  await page.getByRole('button', { name: 'Add a project' }).click(); await page.waitForTimeout(1200); await page.getByRole('button', { name: /Project name \(empty\)/ }).click(); await page.keyboard.type('Compiler'); await page.keyboard.press('Tab');
  await until(() => app.profile!.projects[1]?.title === 'Compiler', 'a new project is kept');
  await edit('Java, Python', 'Java, Python (pandas, NumPy), Rust'); await page.keyboard.press('Enter'); await until(() => app.profile!.skills[0]!.items.length === 3, 'commas in brackets stay together'); assert.deepEqual(app.profile!.skills[0]!.items[1], 'Python (pandas, NumPy)');
});

test('a new resume file waits for a check and can be turned down', async (t) => {
  const { page, app } = await start(t); await page.getByRole('button', { name: /^Me/ }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'r.txt', mimeType: 'text/plain', buffer: Buffer.from(RESUME) }); await page.getByRole('heading', { name: 'Is this right?' }).waitFor();
  assert.deepEqual(app.profile, PROFILE); await page.getByRole('button', { name: 'Keep my old one' }).click(); await page.getByRole('heading', { name: 'My resume' }).waitFor(); assert.deepEqual(app.profile, PROFILE); assert.equal(app.store.get('draft'), null);
});

test('typing in choices and answers keeps spaces, commas and speed', async (t) => {
  const { page, app } = await start(t); await page.getByRole('button', { name: /^Me/ }).click();
  await page.getByLabel('Pay you’d ask for').pressSequentially('25 to 30 an hour', { delay: 60 }); await until(() => app.answers.salary === '25 to 30 an hour', 'the answer is saved'); assert.equal(await page.getByLabel('Pay you’d ask for').inputValue(), '25 to 30 an hour');
  await page.getByLabel('Where?').fill('Halifax'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Up to 8 months' }).click(); await page.getByText('More choices').click(); await page.getByLabel('Company job page address').fill('https://jobs.lever.co/acme/123'); await page.getByRole('button', { name: 'Follow' }).click();
  await until(() => app.settings.search.boards.length === 1, 'the company is followed'); assert.deepEqual([app.settings.search.places, app.settings.search.lengths, app.settings.search.boards], [['Halifax'], [4, 8], [{ provider: 'lever', board: 'acme' }]]);
  assert.equal(app.settings.dailyTailorLimit, 0, 'other choices are untouched'); assert.equal(app.settings.tailorModel, DEFAULTS.tailorModel);
});

test('the board: drag, arrow keys, email updates, notes and reminders', async (t) => {
  const { page, app } = await start(t, { seed: ({ app, rated }) => { for (const n of [1, 2]) app.tracker.apply(rated(n)); app.tracker.suggest({ jobId: 2, stage: 'interview', summary: 'They want to talk', sender: 'jobs@example.com', subject: 'Hi', at: Date.now(), sureOfJob: true }); app.tracker.remind(1, 'Call them', Date.now() - 1000); } });
  const stage = (id: number) => app.tracker.applications().find((a) => a.jobId === id)!.stage, card = (n: number) => page.locator('.app', { hasText: `Company ${n}` });
  await page.getByRole('button', { name: /^Applied/ }).click(); await card(1).waitFor(); assert.match(await page.locator('nav').innerText(), /2/, 'two things need him');
  await card(1).dragTo(page.getByRole('region', { name: 'Test' })); await until(() => stage(1) === 'assessment', 'dragging moves it');
  await card(1).focus(); await page.keyboard.press('ArrowRight'); await until(() => stage(1) === 'interview', 'the arrow key moves it'); await page.keyboard.press('ArrowRight'); await until(() => stage(1) === 'offer', 'it keeps the focus');
  await page.keyboard.press('u'); await until(() => stage(1) === 'interview', 'undo moves it back');
  await page.getByRole('button', { name: 'Move to Interview' }).click(); await until(() => stage(2) === 'interview', 'the email update is accepted'); await page.getByRole('button', { name: 'Done' }).click(); await until(() => app.tracker.reminders().every((r) => r.text !== 'Call them'), 'the reminder is done');

  await card(1).click(); await page.getByLabel('Notes').fill('Ask about Rust'); await page.keyboard.press('Escape'); await until(() => app.tracker.applications().find((a) => a.jobId === 1)!.notes === 'Ask about Rust', 'closing at once still saves the note');
  await card(1).click(); assert.equal(await page.getByLabel('Notes').inputValue(), 'Ask about Rust'); await page.getByLabel('Remind me to').fill('Send thanks'); await page.getByLabel('On', { exact: true }).fill('2027-02-01'); await page.getByRole('button', { name: 'Add', exact: true }).click(); await page.getByText('Send thanks').waitFor();
  await page.getByRole('button', { name: 'I didn’t apply after all' }).click(); await until(() => app.store.job(1)!.status === 'scored', 'it goes back to Jobs'); await page.keyboard.press('u'); await until(() => app.store.job(1)!.status === 'applied' && app.tracker.applications().find((a) => a.jobId === 1)?.notes === 'Ask about Rust', 'undo keeps the notes');
  await page.getByRole('button', { name: 'Add one yourself' }).click(); await page.getByLabel('Company').fill('Bolt'); await page.getByLabel('Job title').fill('Dev'); await page.getByRole('button', { name: 'Add it' }).click(); await page.locator('.app', { hasText: 'Bolt' }).waitFor();
});

test('when JobPilot stops, it says so, a refused change is put back, and it recovers', async (t) => {
  const { page, app, server } = await start(t, { allowErrors: /Failed to load|ERR_/, seed: ({ rated }) => { rated(1, 90); rated(2, 80); } });
  await page.locator('.row').first().waitFor(); await page.route('**/api/**', (r) => r.abort()); await page.keyboard.press('s');
  await page.getByText('JobPilot isn’t running').first().waitFor(); await until(async () => await page.locator('.row').count() === 2, 'the job is back'); assert.equal(app.store.job(1)!.status, 'scored');
  await page.unroute('**/api/**'); await page.locator('main .problem').first().waitFor({ state: 'detached' }); await page.keyboard.press('s'); await until(() => app.store.jobs().some((j) => j.status === 'skipped'), 'it works again'); assert.ok(server.listening);
});

test('new jobs arriving in the background never move the list under him', async (t) => {
  const { page, app, rated } = await start(t, { seed: ({ rated }) => { for (let i = 0; i < 80; i++) rated(i, 69 - (i % 20)); } });
  await page.locator('.row').first().waitFor(); const open = await title(page), scroll = page.locator('.scroll');
  const top = () => page.evaluate(() => { const s = document.querySelector('.scroll')!.getBoundingClientRect(); const r = [...document.querySelectorAll('.row')].map((e) => ({ id: (e as HTMLElement).dataset.id, y: e.getBoundingClientRect().top - s.top })).filter((x) => x.y >= 0).sort((a, b) => a.y - b.y)[0]!; return `${r.id} ${Math.round(r.y)}`; });
  await scroll.evaluate((e) => e.scrollTo(0, 1500)); await page.waitForTimeout(100); const before = await top();
  for (let i = 100; i < 106; i++) rated(i, 95); await page.locator('.tabs', { hasText: '86' }).waitFor();
  assert.equal(await top(), before, 'the same job is at the same height');
  app.store.db.prepare('UPDATE jobs SET score=99 WHERE id=?').run(Number(before.split(' ')[0])); await until(async () => !(await top()).startsWith(before.split(' ')[0]!), 'the top job moves away');
  const moved = await scroll.evaluate((e) => e.scrollTop); assert.ok(moved > 1000 && moved < 2200, `the list does not chase a job that was sorted elsewhere (${moved})`); assert.equal(await title(page), open, 'the open job stays open'); assert.equal(app.store.jobs().length, 86);
});

test('an answer that left before a card was moved never puts the card back', async (t) => {
  const { page, app } = await start(t, { seed: ({ app, rated }) => { app.tracker.apply(rated(1)); } });
  await page.getByRole('button', { name: /^Applied/ }).click(); const card = page.locator('.app', { hasText: 'Company 1' }); await card.waitFor();
  // Hold one answer that still says "Applied", as a slow moment would.
  let release = () => {}, asked = 0, held = false; const wait = new Promise<void>((r) => { release = r; });
  // The sidebar asks first, then the board.
  await page.route('**/api/applications', async (r) => { if (++asked !== 2) return r.continue(); const old = await r.fetch(); held = true; await wait; await r.fulfill({ response: old }); });
  app.tracker.setNotes(1, 'changed elsewhere'); await until(() => held, 'the board asks again');

  await card.focus(); await page.keyboard.press('ArrowRight'); await until(() => app.tracker.applications()[0]!.stage === 'assessment', 'the move is saved'); await page.waitForTimeout(500); release(); await page.waitForTimeout(300);

  assert.equal(await page.getByRole('region', { name: 'Test' }).locator('.app').count(), 1, 'the card stays where he put it');
  await page.keyboard.press('ArrowRight'); await until(() => app.tracker.applications()[0]!.stage === 'interview', 'it still has the focus');
});

const rows = (p: Page) => p.locator('.row b').allInnerTexts();
test('sorting and filters change the list at once and are remembered after a restart', async (t) => {
  const DAY = 86_400_000, { page } = await start(t, { seed: ({ app, rated }) => { rated(1, 90, { postedAt: Date.now() - 9 * DAY, lengths: [4] }); rated(2, 60, { postedAt: Date.now() - DAY, locations: ['Ottawa, ON (Hybrid)'], lengths: [16] }); rated(3, 30, { postedAt: Date.now() - 3 * DAY, locations: ['Ottawa, ON'] }); app.store.db.prepare('UPDATE jobs SET closes_at=? WHERE id=3').run(Date.now() + DAY); } });
  await page.locator('.row').first().waitFor();

  await page.getByLabel('Sort by').selectOption('Newest'); assert.deepEqual(await rows(page), ['Software Intern 2', 'Software Intern 3', 'Software Intern 1']); assert.equal(await title(page), 'Software Intern 2', 'the first one opens');
  await page.getByLabel('Sort by').selectOption('Closing soon'); assert.equal((await rows(page))[0], 'Software Intern 3');
  await page.getByRole('button', { name: 'Filter' }).click(); await page.getByLabel('Place', { exact: true }).selectOption('Ottawa'); assert.deepEqual((await rows(page)).sort(), ['Software Intern 2', 'Software Intern 3']); await page.getByText('2 of 3').waitFor();
  await page.getByLabel('Work type').selectOption('hybrid'); assert.deepEqual(await rows(page), ['Software Intern 2']);

  await page.reload(); await page.locator('.row').first().waitFor();
  assert.deepEqual(await rows(page), ['Software Intern 2']); assert.equal(await page.getByLabel('Sort by').inputValue(), 'closing');
  await page.keyboard.press('s'); await page.getByText('No jobs fit those filters').waitFor(); await page.keyboard.press('u'); await until(async () => (await rows(page)).length === 1, 'undo brings it back');
  await page.getByRole('button', { name: 'Clear', exact: true }).click(); assert.equal((await rows(page)).length, 3); assert.equal(await page.getByLabel('Sort by').inputValue(), 'closing', 'clearing the filters keeps the order');
});

test('a skill that is only in the description finds the job, and the word is marked', async (t) => {
  const { page, app, unread } = await start(t, { seed: ({ app, rated }) => { rated(1, 90); rated(2, 80); app.store.setDescription(2, 'About the team\nWe build tools that thousands of students across the country use every single day.\n\nWhat you bring\n- Python and SQL\n- Curiosity'); } });
  await page.locator('.row').first().waitFor(); await page.getByLabel('Search jobs').fill('python'); await until(async () => (await rows(page)).join() === 'Software Intern 2', 'it is found'); await page.locator('.post mark').first().waitFor();
  assert.deepEqual(await page.locator('.post h3').allInnerTexts(), ['About the team', 'What you bring']); assert.deepEqual(await page.locator('.post li').allInnerTexts(), ['Python and SQL', 'Curiosity']); assert.deepEqual(await page.locator('.post mark').allInnerTexts(), ['Python']);
  const n = unread(3); app.store.setDescription(n, 'Python again'); await until(async () => (await rows(page)).length === 2, 'a description that arrives while searching is found too');
  await page.getByLabel('Search jobs').fill('cobol'); await page.getByText('Nothing matches that').waitFor();
});

test('applications: counts per week, and a list that sorts, filters and is remembered', async (t) => {
  const DAY = 86_400_000, { page } = await start(t, { seed: ({ app, rated }) => { for (const [n, ago, stage] of [[1, 0, 'applied'], [2, 7, 'interview'], [3, 40, 'applied']] as const) { const id = rated(n); app.tracker.apply(id); if (stage !== 'applied') app.tracker.setStage(id, stage); app.store.db.prepare('UPDATE applications SET applied_at=? WHERE job_id=?').run(Date.now() - ago * DAY, id); } } });
  const names = () => page.locator('.sent b').allInnerTexts(); await page.getByRole('button', { name: /^Applied/ }).click();
  await page.locator('.weeks').waitFor(); const n = (await page.locator('.weeks dd').allInnerTexts()).map(Number); assert.deepEqual([n[0], n[1], n.at(-1)], [1, 1, 3]);

  await page.getByRole('button', { name: 'List', exact: true }).click(); await page.getByLabel('Sort by').selectOption('Oldest first'); assert.deepEqual(await names(), ['Company 3', 'Company 2', 'Company 1']);
  await page.getByLabel('Applied', { exact: true }).selectOption('Last 30 days'); assert.deepEqual(await names(), ['Company 2', 'Company 1']); await page.getByLabel('Stage').selectOption('Interview'); assert.deepEqual(await names(), ['Company 2']);

  await page.reload(); await page.getByRole('button', { name: /^Applied/ }).click(); await page.locator('.sent').waitFor(); assert.deepEqual(await names(), ['Company 2']);
  await page.getByRole('button', { name: /Company 2/ }).click(); await page.getByLabel('Notes').waitFor(); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Clear', exact: true }).click(); assert.equal((await names()).length, 3);
});

test('a refresh that lands before the browser reports scrolling does not move the list back', async (t) => {
  const { page, rated } = await start(t, { seed: ({ rated }) => { for (let i = 0; i < 80; i++) rated(i, 69 - (i % 20)); } }); await page.locator('.row').first().waitFor();
  // The browser reports scrolling a moment after it happens. Here that report never comes, which is the worst case.
  await page.evaluate(() => window.addEventListener('scroll', (e) => e.stopImmediatePropagation(), true));
  for (let i = 0; i < 25; i++) await page.keyboard.press('ArrowDown'); const at = () => page.locator('.scroll').evaluate((e) => e.scrollTop), before = await at(); assert.ok(before > 300);

  rated(100, 1); await page.locator('.tabs', { hasText: '81' }).waitFor();

  assert.ok(Math.abs(await at() - before) < 2, `moved from ${before} to ${await at()}`); assert.ok(await inView(page));
});
